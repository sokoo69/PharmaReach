import { randomUUID } from "node:crypto";
import { id, ownId, type Attack } from "./attack";
import type { Ids } from "./company";

const doctor = (territoryId: string, own: Ids) => ({
  name: "Dr. Test Person",
  specialty: "Medicine",
  degree: "MBBS",
  doctorClass: "A",
  territoryId,
  chambers: [{ name: "Chamber", lat: own.chamber.lat, lng: own.chamber.lng }],
});
const pharmacy = (territoryId: string, own: Ids) => ({
  name: "Test Pharmacy",
  lat: own.chamber.lat,
  lng: own.chamber.lng,
  territoryId,
});
const depot = { code: "DEP-TST", name: "Test depot" };
const distributor = (depotId: string) => ({ code: "DST-TST", name: "Test dist", depotId });

export const ORG_AND_PEOPLE: Attack[] = [
  {
    route: "POST org-nodes",
    what: "parent",
    body: (v) => ({ type: "TERRITORY", parentId: v.area, code: "TST-9", name: "Test" }),
  },
  {
    route: "PATCH org-nodes/[id]",
    what: "unit",
    params: id("territory"),
    body: () => ({ code: "TST-8", name: "Renamed" }),
  },
  { route: "DELETE org-nodes/[id]", what: "unit", params: id("territory"), last: true },
  {
    route: "POST users",
    what: "role",
    body: (v) => ({ name: "New Person", email: `${randomUUID()}@x.test`, roleIds: [v.role] }),
  },
  {
    route: "PATCH users/[id]",
    what: "user",
    params: id("person"),
    body: () => ({ name: "Renamed", email: `${randomUUID()}@x.test`, status: "ACTIVE" }),
  },
  {
    route: "PUT users/[id]/roles",
    what: "user",
    params: id("person"),
    body: (_v, own) => ({ roleIds: [own.role] }),
    last: true,
  },
  {
    route: "PUT users/[id]/roles",
    what: "role",
    params: ownId("person"),
    body: (v) => ({ roleIds: [v.role] }),
    last: true,
  },
  {
    route: "POST users/[id]/assignments",
    what: "user",
    params: id("person"),
    body: (_v, own) => ({ kind: "TERRITORY", nodeId: own.territory, startDate: own.today }),
    last: true,
  },
  {
    route: "POST users/[id]/assignments",
    what: "territory",
    params: ownId("person"),
    body: (v, own) => ({ kind: "TERRITORY", nodeId: v.territory, startDate: own.today }),
    last: true,
  },
  {
    route: "POST users/[id]/assignments/end",
    what: "user",
    params: id("person"),
    body: (_v, own) => ({ kind: "TERRITORY", endDate: own.today }),
    last: true,
  },
  {
    route: "PATCH roles/[id]",
    what: "role",
    params: id("customRole"),
    body: () => ({ name: "Taken over", permissions: [] }),
  },
  { route: "DELETE roles/[id]", what: "role", params: id("customRole"), last: true },
  { route: "POST devices/[id]/lock", what: "device", params: id("device") },
  { route: "POST devices/[id]/approve", what: "device", params: id("device"), last: true },
];

export const MASTER_DATA: Attack[] = [
  { route: "POST doctors", what: "territory", body: (v, own) => doctor(v.territory, own) },
  {
    route: "PATCH doctors/[id]",
    what: "doctor",
    params: id("doctor"),
    body: (_v, own) => doctor(own.territory, own),
  },
  {
    route: "PATCH doctors/[id]",
    what: "territory",
    params: ownId("doctor"),
    body: (v, own) => doctor(v.territory, own),
  },
  { route: "DELETE doctors/[id]", what: "doctor", params: id("doctor"), last: true },
  { route: "POST pharmacies", what: "territory", body: (v, own) => pharmacy(v.territory, own) },
  {
    route: "PATCH pharmacies/[id]",
    what: "pharmacy",
    params: id("pharmacy"),
    body: (_v, own) => pharmacy(own.territory, own),
  },
  {
    route: "PATCH pharmacies/[id]",
    what: "territory",
    params: ownId("pharmacy"),
    body: (v, own) => pharmacy(v.territory, own),
  },
  { route: "DELETE pharmacies/[id]", what: "pharmacy", params: id("pharmacy"), last: true },
  {
    route: "PATCH products/[id]",
    what: "product",
    params: id("product"),
    body: () => ({ code: "PAR500", name: "Renamed", price: "1.00" }),
  },
  {
    route: "PATCH products/[id]/promotion",
    what: "product",
    params: id("product"),
    body: () => ({ isFocus: true }),
  },
  { route: "DELETE products/[id]", what: "product", params: id("product"), last: true },
  { route: "PATCH depots/[id]", what: "depot", params: id("depot"), body: () => depot },
  { route: "DELETE depots/[id]", what: "depot", params: id("depot"), last: true },
  {
    route: "POST depots/[id]/assignments",
    what: "depot",
    params: id("depot"),
    body: (_v, own) => ({ userId: own.person, startDate: own.today }),
  },
  {
    route: "POST depots/[id]/assignments",
    what: "user",
    params: ownId("depot"),
    body: (v, own) => ({ userId: v.mpo, startDate: own.today }),
  },
  {
    route: "POST depots/assignments/[id]/end",
    what: "assignment",
    params: id("depotAssignment"),
    last: true,
  },
  {
    route: "PUT depots/[id]/coverage",
    what: "depot",
    params: id("depot"),
    body: (_v, own) => ({ nodeIds: [own.area] }),
    last: true,
  },
  {
    route: "PUT depots/[id]/coverage",
    what: "unit",
    params: ownId("depot"),
    body: (v) => ({ nodeIds: [v.area] }),
    last: true,
  },
  { route: "POST distributors", what: "depot", body: (v) => distributor(v.depot) },
  {
    route: "PATCH distributors/[id]",
    what: "distributor",
    params: id("distributor"),
    body: (_v, own) => ({ ...distributor(own.depot), code: "DST-TS2" }),
  },
  {
    route: "DELETE distributors/[id]",
    what: "distributor",
    params: id("distributor"),
    last: true,
  },
  {
    route: "POST distributors/[id]/users",
    what: "distributor",
    params: id("distributor"),
    body: (_v, own) => ({ userId: own.portalUser }),
  },
  {
    route: "POST distributors/[id]/users",
    what: "user",
    params: ownId("distributor"),
    body: (v) => ({ userId: v.portalUser }),
  },
  {
    route: "POST distributors/users/[id]/end",
    what: "link",
    params: id("distributorUser"),
    last: true,
  },
];
