import type { Task, Room } from "./tasks";
import type { TaskStatusInfo, TaskStatus } from "./taskStatus";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export type RecommendationMode =
  | "five_minutes"
  | "fifteen_minutes"
  | "thirty_minutes"
  | "max_points"
  | "most_neglected"
  | "one_big"
  | "weekend";

export const RECOMMENDATION_MODES: RecommendationMode[] = [
  "five_minutes",
  "fifteen_minutes",
  "thirty_minutes",
  "max_points",
  "most_neglected",
  "one_big",
  "weekend",
];

const MODE_LABELS: Record<RecommendationMode, string> = {
  five_minutes: "mam 5 minut",
  fifteen_minutes: "mam 15 minut",
  thirty_minutes: "mam 30 minut",
  max_points: "chcę nabić punkty",
  most_neglected: "chcę ogarnąć najbardziej zaniedbane",
  one_big: "chcę jedno większe zadanie",
  weekend: "weekend",
};

export function getRecommendationModeLabel(mode: RecommendationMode): string {
  return MODE_LABELS[mode];
}

export interface Recommendation {
  task: Task;
  status: TaskStatus;
  statusInfo: TaskStatusInfo;
  score: number;
  reasons: string[];
  room: Room | null;
  category: { id: string; name: string; kind: string } | null;
  mode: RecommendationMode;
}

export function useRecommendations(includeDone = false) {
  return useQuery({
    queryKey: ['recommendations', includeDone],
    queryFn: () => api<Recommendation[]>('/recommendations?includeDone=' + includeDone),
  })
}
