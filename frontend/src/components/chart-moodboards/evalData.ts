export interface EvalMetricBar {
  id: string;
  label: string;
  short: string;
  value: number;
  color: string;
  colorDeep: string;
  glow: string;
}

export const EVAL_METRICS: EvalMetricBar[] = [
  {
    id: "precision",
    label: "Crash Precision",
    short: "PREC",
    value: 95.2,
    color: "#8AD1B3",
    colorDeep: "#5A9B80",
    glow: "rgba(138, 209, 179, 0.38)",
  },
  {
    id: "recall",
    label: "Crash Recall",
    short: "RECALL",
    value: 98.3,
    color: "#A6B8F0",
    colorDeep: "#6F83C2",
    glow: "rgba(166, 184, 240, 0.38)",
  },
  {
    id: "f1",
    label: "Crash F1",
    short: "F1",
    value: 96.7,
    color: "#C3B1E1",
    colorDeep: "#8B78B0",
    glow: "rgba(195, 177, 225, 0.38)",
  },
  {
    id: "acc",
    label: "Overall Acc",
    short: "ACC",
    value: 97.9,
    color: "#8AD1B3",
    colorDeep: "#55947B",
    glow: "rgba(138, 209, 179, 0.42)",
  },
  {
    id: "pothole",
    label: "Pothole Reject",
    short: "REJECT",
    value: 95.0,
    color: "#E4B082",
    colorDeep: "#B57F50",
    glow: "rgba(228, 176, 130, 0.38)",
  },
];

export const CONFUSION_LABELS = ["CRASH", "POTHOLE", "BRAKE", "NORMAL"] as const;

export const CONFUSION_MATRIX: number[][] = [
  [59, 1, 0, 0],
  [3, 57, 0, 0],
  [0, 0, 60, 0],
  [0, 1, 0, 59],
];
