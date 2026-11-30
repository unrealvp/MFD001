import { TbRulerMeasure2 } from "react-icons/tb";
import { TbRulerMeasure } from "react-icons/tb";


import {
  INPUT,
  makeIconItem,
  makeTextItem,
  type PayloadItem,
} from "./e3ds/payloadItemFactory";

export const DIMENSIONS_ITEMS: PayloadItem[] = [
  makeIconItem({ pHeight: INPUT }, TbRulerMeasure2),
  makeIconItem({ pWidth: INPUT }, TbRulerMeasure),
];

export const DEFAULT_VIEW_PAYLOAD = { pMoveToLocation: 0 };

export const CAPTURE_ITEM: PayloadItem = makeTextItem({ pCapture: "1" }, "Capture");

export const RECORD_SWITCH: PayloadItem[] = [
  makeTextItem({ pRecord: "1" }, "Record"),
  makeTextItem({ pRecord: "0" }, "Stop"),
]

export const ANIMATE_SWITCH: PayloadItem[] = [
  makeTextItem({ pAnimate: "0" }, "Close"),
  makeTextItem({ pAnimate: "1" }, "Open"),
]

export const COLLAPSE_SWITCH: PayloadItem[] = [
  makeTextItem({ pCollapse: "0" }, "Expand"),
  makeTextItem({ pCollapse: "1" }, "Collapse"),
]

export const COLLAPSE_SKIP_LABEL = "Skip";

export const ANIMATE_REVERSE_LABEL = "Reverse";

export const REQUEST_STATE_PAYLOAD = { pGetState: "1" };

export const TOGGLE_POCKET_VISIBILITY: PayloadItem[] = [
  makeTextItem({ pPocketHidden: 1 }, "Pocket Show"),
  makeTextItem({ pPocketHidden: 0 }, "Pocket Hide"),
]

export const PIVOTER_SWITCH: PayloadItem[] = [
  makeTextItem({ pPivoter: "0" }, "Pivot Off"),
  makeTextItem({ pPivoter: "1" }, "Pivot On"),
]

export const LAST_HANDLE_SWITCH: PayloadItem[] = [
  makeTextItem({ pLastHandle: 0 }, "Handle Panic"),
  makeTextItem({ pLastHandle: 1 }, "Handle Lever"),
]

export const MODULES_SWITCH: PayloadItem[] = [
  makeTextItem({ pSwitchModule: 0 }, "Single"),
  makeTextItem({ pSwitchModule: 1 }, "Paired"),
]
