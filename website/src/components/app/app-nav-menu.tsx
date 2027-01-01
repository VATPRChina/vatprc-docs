import { RequireRole } from "../require-role";
import { LanguageToggle } from "./language-toggle";
import { ModeToggleSegmented } from "./theme-toggle";
import { UserInfo } from "./user-info";
import { usePermissions, UserRole } from "@/lib/client";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Accordion, Button, Drawer, Menu } from "@mantine/core";
import { Link, useLocation } from "@tanstack/react-router";
import { ComponentProps, PropsWithChildren, useState } from "react";
import type { IconType } from "react-icons";
import {
  TbChevronDown,
  TbExternalLink,
  TbInfoCircle,
  TbUsers,
  TbShieldLock,
  TbScale,
  TbNotes,
  TbPhoto,
  TbCode,
  TbMessages,
  TbCalendarEvent,
  TbSpeakerphone,
  TbUserSearch,
  TbPhotoUp,
  TbTable,
  TbRoute,
  TbPlaneDeparture,
  TbBook,
  TbHeadset,
  TbApps,
  TbMap,
  TbCloud,
  TbCheckupList,
  TbRadar,
  TbListDetails,
  TbStairsUp,
  TbFilePlus,
  TbArrowsExchange,
  TbSchool,
  TbFiles,
  TbPackage,
  TbFileCertificate,
  TbWorld,
  TbRulerMeasure,
  TbRadio,
  TbBook2,
  TbPlane,
  TbBan,
  TbRadar2,
} from "react-icons/tb";

interface NavItem {
  label: MessageDescriptor;
  href: string;
  external?: boolean;
  icon: IconType;
  requireRole?: UserRole | UserRole[];
}

interface NavGroupData {
  title: MessageDescriptor;
  items: NavItem[];
}

const firstPathSegment = (path: string) => "/" + (path.split("/")[1] ?? "");

const getActiveGroup = (pathname: string, groups: readonly NavGroupData[]): number | undefined => {
  const segment = firstPathSegment(pathname.replace(/^\/(en|zh-cn)(?=\/|$)/, ""));
  if (segment === "/") return undefined;

  const index = groups.findIndex((group) =>
    group.items.some((item) => !item.external && firstPathSegment(item.href) === segment),
  );
  return index === -1 ? undefined : index;
};

const volunteerItems: NavItem[] = [
  { icon: TbUserSearch, label: msg`User List`, href: "/users" },
  { icon: TbPhotoUp, label: msg`Image Upload Tool`, href: "/docs/utils/image" },
  { icon: TbTable, label: msg`Sheet Management`, href: "/sheets", requireRole: "staff" },
  {
    icon: TbRoute,
    label: msg`Preferred Routes`,
    href: "/navdata/preferred-routes",
    requireRole: ["event-coordinator", "operation-director-assistant"],
  },
];

const getContents = (volunteer: boolean): NavGroupData[] => [
  {
    title: msg`Division`,
    items: [
      { icon: TbInfoCircle, label: msg`Introduction`, href: "/division/introduction" },
      { icon: TbUsers, label: msg`Staff`, href: "/division/staff" },
      { icon: TbShieldLock, label: msg`Privacy Policy`, href: "/division/privacy" },
      { icon: TbScale, label: msg`Division Policies`, href: "/division/policy" },
      { icon: TbNotes, label: msg`Meeting Notes`, href: "/division/meeting" },
      {
        icon: TbPhoto,
        label: msg`Logo Pack`,
        href: "https://files.vatprc.net/VATPRC_2022_Logo_Pack_v1.0.zip",
        external: true,
      },
      { icon: TbCode, label: msg`API Document`, href: "/division/api", external: true },
      { icon: TbMessages, label: msg`Forum`, href: "https://community.vatprc.net", external: true },
      { icon: TbCalendarEvent, label: msg`Event`, href: "/events" },
      {
        icon: TbSpeakerphone,
        label: msg`Announcement`,
        href: "https://community.vatprc.net/c/69-category/12-category/12",
        external: true,
      },
      ...(volunteer ? volunteerItems : []),
    ],
  },
  {
    title: msg`Pilot`,
    items: [
      { icon: TbPlaneDeparture, label: msg`Start to Fly`, href: "/pilot/start-to-fly" },
      { icon: TbBook, label: msg`Introduction to Fly`, href: "/pilot/introduction-to-fly" },
      { icon: TbHeadset, label: msg`Community & Teamspeak 3`, href: "/pilot/ts3" },
      { icon: TbApps, label: msg`Pilot Softwares`, href: "/pilot/pilot-softwares" },
      { icon: TbMap, label: msg`Charts`, href: "https://chartfox.org/", external: true },
      { icon: TbCloud, label: msg`Weather`, href: "https://metar-taf.com/", external: true },
      { icon: TbCheckupList, label: msg`Flight plan checker`, href: "/flights" },
    ],
  },
  {
    title: msg`Controller`,
    items: [
      { icon: TbRadar, label: msg`ATC Center`, href: "/controllers" },
      { icon: TbListDetails, label: msg`Controller List`, href: "/controller/controller-list" },
      { icon: TbStairsUp, label: msg`Progression Guide`, href: "/controller/controller-regulations" },
      { icon: TbFilePlus, label: msg`Controller Application`, href: "/controllers/applications/new" },
      { icon: TbArrowsExchange, label: msg`Visiting & Transfer`, href: "/controller/visiting-and-transferring" },
      { icon: TbSchool, label: msg`Moodle`, href: "https://moodle.vatprc.net", external: true },
      { icon: TbFiles, label: msg`Sector Files`, href: "/controller/sector" },
      {
        icon: TbPackage,
        label: msg`vatSys Releases`,
        href: "/controller/sector-releases",
        requireRole: ["controller", "software-engineer"],
      },
      { icon: TbFileCertificate, label: msg`Letter of Agreement`, href: "/controller/loa" },
    ],
  },
  {
    title: msg`Airspace`,
    items: [
      { icon: TbWorld, label: msg`Airspace`, href: "/airspace/fir" },
      { icon: TbRulerMeasure, label: msg`China RVSM`, href: "/airspace/rvsm" },
      { icon: TbRadio, label: msg`ATC Positions & Frequencies`, href: "/airspace/station" },
      { icon: TbBook2, label: msg`Standard Operation Procedures`, href: "/airspace/sop" },
      { icon: TbPlane, label: msg`VFR Policy`, href: "/airspace/vfr" },
      { icon: TbBan, label: msg`Restricted Airspaces`, href: "/airspace/restricted" },
      {
        icon: TbFilePlus,
        label: msg`Limited Airspace Applications`,
        href: "/airspace/areas/limited/requests",
        requireRole: ["airspace-applicant", "operation-director"],
      },
      { icon: TbRadar2, label: msg`Radar Coverage`, href: "/airspace/radar-coverage" },
    ],
  },
];

const MaybeRequireRole: React.FC<PropsWithChildren<{ role?: UserRole | UserRole[] }>> = ({
  role,
  children,
}: PropsWithChildren<{ role?: UserRole | UserRole[] }>) =>
  role ? <RequireRole role={role}>{children}</RequireRole> : children;

const NavMenuLink: React.FC<{ item: NavItem }> = ({ item }: { item: NavItem }) => {
  const { i18n } = useLingui();
  const className =
    "relative flex h-full flex-col items-center justify-center gap-2 rounded-lg border bg-gray-50 p-3 text-center text-sm font-medium leading-tight hover:border-vatprc/40 hover:bg-vatprc/5 focus-visible:outline-vatprc dark:border-gray-700 dark:bg-gray-900 dark:hover:border-vatprc-bright dark:hover:bg-gray-800";
  const inner = (
    <>
      <item.icon size={24} aria-hidden className="text-vatprc dark:text-vatprc-bright" />
      {i18n._(item.label)}
      {item.external && <TbExternalLink aria-hidden className="text-dimmed absolute top-2 right-2" size={14} />}
    </>
  );

  return item.external ? (
    <a className={className} href={item.href} target="_blank" rel="noopener noreferrer">
      {inner}
    </a>
  ) : (
    <Link className={className} to={item.href}>
      {inner}
    </Link>
  );
};

const NavGroupItems: React.FC<{ group: NavGroupData }> = ({ group }: { group: NavGroupData }) => (
  <ul className="grid auto-rows-fr grid-cols-2 gap-2 lg:w-144 lg:grid-cols-4 lg:p-2">
    {group.items.map((item) => (
      <MaybeRequireRole key={item.href} role={item.requireRole}>
        <li>
          <NavMenuLink item={item} />
        </li>
      </MaybeRequireRole>
    ))}
  </ul>
);

export const NavMenu: React.FC<ComponentProps<"div">> = (props) => {
  const contents = getContents(usePermissions().includes("volunteer"));
  const { i18n } = useLingui();
  const pathname = useLocation({ select: (location) => location.pathname });
  const activeIndex = getActiveGroup(pathname, contents);
  const [openedIndex, setOpenedIndex] = useState<number | null>(null);

  return (
    <div {...props} className="flex flex-wrap items-center gap-1">
      {contents.map((group, i) => (
        <Menu
          key={i}
          trigger="click-hover"
          position="bottom-start"
          opened={openedIndex === i}
          onChange={(opened) => setOpenedIndex((current) => (opened ? i : current === i ? null : current))}
        >
          <Menu.Target>
            <Button
              variant="subtle"
              color="gray"
              className="group"
              style={{
                borderBottom: `2px solid ${i === activeIndex ? "var(--color-vatprc)" : "transparent"}`,
              }}
              rightSection={<TbChevronDown size={14} className="transition-transform group-aria-expanded:rotate-180" />}
            >
              {i18n._(group.title)}
            </Button>
          </Menu.Target>
          <Menu.Dropdown onClick={() => setOpenedIndex(null)}>
            <NavGroupItems group={group} />
          </Menu.Dropdown>
        </Menu>
      ))}
    </div>
  );
};

export const NavMenuDrawer: React.FC<ComponentProps<typeof Drawer>> = (props) => {
  const contents = getContents(usePermissions().includes("volunteer"));
  const { i18n } = useLingui();
  const pathname = useLocation({ select: (location) => location.pathname });
  const activeIndex = getActiveGroup(pathname, contents);

  return (
    <Drawer {...props}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <ModeToggleSegmented />
            <LanguageToggle />
          </div>
          <UserInfo />
        </div>
        <Accordion defaultValue={activeIndex === undefined ? null : String(activeIndex)}>
          {contents.map((group, i) => (
            <Accordion.Item key={i} value={String(i)}>
              <Accordion.Control>{i18n._(group.title)}</Accordion.Control>
              <Accordion.Panel>
                <NavGroupItems group={group} />
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      </div>
    </Drawer>
  );
};
