use std::num::NonZeroU64;
use std::sync::Arc;

use serenity::all::{
    Channel, ChannelFlags, ChannelType, CreateAllowedMentions, CreateEmbed, CreateForumPost,
    CreateMessage, EditMessage, EditThread, GuildChannel, GuildId, Http, HttpError, MessageId,
    Nonce, Permissions,
};
use serenity::utils::parse_message_url;
use ulid::Ulid;
use url::Url;

use crate::modules::event::model::Event;
use crate::settings::Discord;

#[derive(Clone)]
pub struct DiscordEventClient {
    http: Arc<Http>,
    guild_id: GuildId,
}

impl DiscordEventClient {
    pub fn from_settings(settings: &Discord) -> anyhow::Result<Option<Self>> {
        let Some(guild_id) = settings.guild_id.as_deref().filter(|_| settings.enabled) else {
            return Ok(None);
        };
        let guild_id = GuildId::new(guild_id.parse::<NonZeroU64>()?.get());
        let http = Http::new(settings.token.trim());
        Ok(Some(Self {
            http: Arc::new(http),
            guild_id,
        }))
    }

    pub async fn channels(&self) -> serenity::Result<Vec<GuildChannel>> {
        let http = &*self.http;
        let (guild, member, channels) = tokio::try_join!(
            self.guild_id.to_partial_guild(http),
            async {
                let bot = http.get_current_user().await?;
                self.guild_id.member(http, bot.id).await
            },
            self.guild_id.channels(http),
        )?;
        let mut channels: Vec<_> = channels
            .into_values()
            .filter(|channel| {
                let permissions = guild.user_permissions_in(channel, &member);
                permissions.contains(
                    Permissions::VIEW_CHANNEL
                        | Permissions::SEND_MESSAGES
                        | Permissions::EMBED_LINKS,
                ) && match channel.kind {
                    ChannelType::Text | ChannelType::News => true,
                    ChannelType::Forum => {
                        // shortcut: forums with required tags need a tag selector before publishing.
                        permissions.contains(Permissions::MANAGE_THREADS)
                            && !channel.flags.contains(ChannelFlags::REQUIRE_TAG)
                    }
                    _ => false,
                }
            })
            .collect();
        channels.sort_by(|a, b| (&a.name, a.id).cmp(&(&b.name, b.id)));
        Ok(channels)
    }

    pub async fn publish(&self, channel: &GuildChannel, event: &Event) -> serenity::Result<String> {
        let http = &*self.http;
        let message = CreateMessage::new()
            .embed(event_embed(event))
            .allowed_mentions(CreateAllowedMentions::new());
        let (channel_id, message_id) = if channel.kind == ChannelType::Forum {
            let thread = channel
                .create_forum_post(http, CreateForumPost::new(forum_title(event), message))
                .await?;
            // The starter message and its forum thread share a snowflake.
            (thread.id, MessageId::new(thread.id.get()))
        } else {
            let event_id = Ulid::from(event.id).to_string();
            let message = channel
                .id
                .send_message(
                    http,
                    message
                        .nonce(Nonce::String(event_id[1..].to_owned()))
                        .enforce_nonce(true),
                )
                .await?;
            (message.channel_id, message.id)
        };

        Ok(message_id.link(channel_id, Some(self.guild_id)))
    }

    pub async fn discard(&self, link: &str) -> anyhow::Result<()> {
        let (_, channel_id, message_id) =
            parse_message_url(link).ok_or_else(|| anyhow::anyhow!("invalid Discord post link"))?;
        let http = &*self.http;
        if channel_id.get() == message_id.get() {
            channel_id.delete(http).await?;
        } else {
            channel_id.delete_message(http, message_id).await?;
        }
        Ok(())
    }

    pub async fn update(&self, link: &str, event: &Event) -> anyhow::Result<()> {
        let Some((guild_id, channel_id, message_id)) = parse_message_url(link) else {
            anyhow::bail!("invalid stored Discord post link");
        };
        anyhow::ensure!(
            guild_id == self.guild_id,
            "Discord post belongs to another server"
        );
        let http = &*self.http;
        if channel_id.get() == message_id.get() {
            let Channel::Guild(thread) = channel_id.to_channel(http).await? else {
                anyhow::bail!("the stored Discord forum post is not a server channel");
            };
            if thread
                .thread_metadata
                .is_some_and(|thread| thread.archived || thread.locked)
            {
                return Ok(());
            }
            let title = forum_title(event);
            if thread.name != title {
                channel_id
                    .edit_thread(http, EditThread::new().name(title))
                    .await?;
            }
        }
        channel_id
            .edit_message(
                http,
                message_id,
                EditMessage::new()
                    .embed(event_embed(event))
                    .allowed_mentions(CreateAllowedMentions::new()),
            )
            .await?;
        Ok(())
    }
}

pub fn post_was_deleted(error: &anyhow::Error) -> bool {
    matches!(
        error.downcast_ref::<serenity::Error>(),
        Some(serenity::Error::Http(HttpError::UnsuccessfulRequest(response)))
            if matches!(response.error.code, 10003 | 10008)
    )
}

fn event_embed(event: &Event) -> CreateEmbed {
    let mut embed = CreateEmbed::new()
        .title(event_title(event).chars().take(256).collect::<String>())
        .url(format!(
            "https://www.vatprc.net/events/{}",
            Ulid::from(event.id)
        ))
        .field(
            "活动时间 / Event time",
            discord_time_range(event.start_at, event.end_at),
            false,
        );

    if !event.description.trim().is_empty() {
        embed = embed.description(
            event
                .description
                .trim()
                .chars()
                .take(4096)
                .collect::<String>(),
        );
    }
    if let Some(title) = event
        .title_en
        .as_deref()
        .filter(|title| !title.trim().is_empty())
    {
        embed = embed.field(
            "English title",
            title.trim().chars().take(256).collect::<String>(),
            false,
        );
    }
    if let (Some(start), Some(end)) = (event.start_booking_at, event.end_booking_at) {
        embed = embed.field(
            "机组预约 / Pilot booking",
            discord_time_range(start, end),
            false,
        );
    }
    if let Some(start) = event.start_atc_booking_at {
        embed = embed.field(
            "管制员预约 / ATC booking",
            discord_time_range(start, event.start_at),
            false,
        );
    }
    for (label, link) in [
        ("论坛 / Forum", &event.community_link),
        ("VATSIM", &event.vatsim_link),
    ] {
        if let Some(url) = http_url(link.as_deref()).filter(|url| url.as_str().len() <= 500) {
            embed = embed.field(label, format!("<{url}>"), true);
        }
    }
    if let Some(image) = http_url(event.image_url.as_deref()) {
        embed = embed.image(image.to_string());
    }
    embed
}

fn discord_time_range(
    start: chrono::DateTime<chrono::Utc>,
    end: chrono::DateTime<chrono::Utc>,
) -> String {
    format!("<t:{}:F> → <t:{}:F>", start.timestamp(), end.timestamp())
}

fn event_title(event: &Event) -> &str {
    let title = event.title.trim();
    if title.is_empty() {
        "VATPRC Event"
    } else {
        title
    }
}

fn forum_title(event: &Event) -> String {
    event_title(event).chars().take(100).collect()
}

fn http_url(value: Option<&str>) -> Option<Url> {
    Url::parse(value?)
        .ok()
        .filter(|url| matches!(url.scheme(), "http" | "https"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_embed_reflects_edits_and_respects_discord_field_limits() {
        let start = chrono::DateTime::from_timestamp(1_800_000_000, 0).unwrap();
        let end = start + chrono::TimeDelta::hours(2);
        let mut event = Event {
            id: Ulid::generate().into(),
            created_at: start,
            updated_at: start,
            title: "活动".repeat(150),
            title_en: Some("Event".into()),
            start_at: start,
            end_at: end,
            start_booking_at: None,
            end_booking_at: None,
            start_atc_booking_at: None,
            image_url: Some("https://example.test/banner.png".into()),
            community_link: None,
            vatsim_link: None,
            description: "活动".repeat(2200),
            discord_link: None,
        };

        let published = serde_json::to_value(event_embed(&event)).unwrap();
        assert_eq!(published["title"].as_str().unwrap().chars().count(), 256);
        assert_eq!(
            published["description"].as_str().unwrap().chars().count(),
            4096
        );
        assert_eq!(forum_title(&event).chars().count(), 100);
        assert_eq!(published["image"]["url"], "https://example.test/banner.png");

        event.title = "Updated title".into();
        event.description = "Updated description".into();
        event.image_url = None;
        event.end_at += chrono::TimeDelta::hours(1);
        let updated = serde_json::to_value(event_embed(&event)).unwrap();
        assert_eq!(updated["title"], event.title);
        assert_eq!(updated["description"], event.description);
        assert!(updated["image"].is_null());
        assert_ne!(
            updated["fields"][0]["value"],
            published["fields"][0]["value"]
        );
        assert_eq!(updated["url"], published["url"]);
    }
}
