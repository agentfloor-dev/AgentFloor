// Long-lived controllers created once the office scene exists.
import type { DocRunner } from "./docs/runner";
import type { MeetingRunner } from "./meeting/flow";
import type { OfficeScene } from "./office/scene";
import type { TaskRunner } from "./orchestrator";

export const services: { scene?: OfficeScene; tasks?: TaskRunner; meeting?: MeetingRunner; docs?: DocRunner } = {};
