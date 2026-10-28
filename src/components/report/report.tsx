import { Hub, type HubProps } from "./hub/hub";

/**
 * The developer report. The pieces live in ./hub (hero, one file per tab);
 * this entry point keeps the name every page imports.
 */
export function Report(props: HubProps) {
  return <Hub {...props} />;
}
