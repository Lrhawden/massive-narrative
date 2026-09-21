export type DisplayMedia = {
  id?: string;
  kind: string;
  storage_path: string | null;
  caption?: string | null;
  alt_text?: string | null;
  width?: number | null;
  height?: number | null;
  url?: string | null;
};

export type DisplaySender = {
  name: string;
  title: string | null;
  accent_colour: string;
  avatar: DisplayMedia | null;
};

export type DisplayItem = {
  kind: "dispatch" | "dispatch_split" | "score" | "effect" | "match" | "moment";
  id: string;
  pinned?: boolean;

  title?: string | null;
  body?: string | null;
  turn?: number | null;
  sent_at?: string | null;
  target_type?: string | null;
  target_faction_id?: string | null;
  faction_sort_order?: number | null;
  reveal_mode?: string;
  reveal_delay_ms?: number;
  sender?: DisplaySender | null;
  hero?: DisplayMedia | null;
  media?: DisplayMedia[];
  columns?: {
    target_faction_id: string;
    faction: string;
    faction_colour: string;
    faction_sort_order: number;
    item: DisplayItem | null;
  }[];
  sealed?: boolean;
  points?: number;
  reason?: string | null;
  player?: string | null;
  faction?: string | null;
  faction_colour?: string | null;
  category?: string | null;
  status?: string | null;
  system?: string | null;
  mission?: string | null;
  participants?: {
    player: string;
    role: string;
    outcome: string | null;
    faction: string | null;
    faction_colour: string | null;
  }[];
};

export type RevealItem = {
  score_event_id: string;
  points: number;
  title: string;
  body: string | null;
  player: string | null;
  faction: string | null;
  faction_colour: string | null;
  turn: number | null;
  media?: DisplayMedia | null;
};

export type DisplayTracker = {
  id: string;
  name: string;
  kind: "counter" | "item_set";
  scope: "faction" | "global";
  target: number | null;
  states: { key: string; label: string; colour: string }[] | null;
  values: { faction_id: string; faction: string; colour: string; value: number }[];
  global_value: number | null;
  items: {
    id: string;
    hidden: boolean;
    label: string | null;
    state: string | null;
    held_by_name: string | null;
    held_by_colour: string | null;
  }[];
};

export type DisplayOutcome = {
  id: string;
  name: string;
  tier: "major" | "minor" | "draw";
  flavour: string | null;
  faction: string | null;
  faction_colour: string | null;
  turn: number | null;
  declared_at: string | null;
};

export type DisplayFeed = {
  event: {
    id: string;
    name: string;
    current_turn: number;
    status: string;
    final_turn?: number | null;
    display_show_factions?: boolean;
    outcome?: DisplayOutcome | null;
  };
  factions: { id: string; name: string; colour: string; total: number; sort_order?: number }[];
  timeline: DisplayItem[];
  active_effects: { id: string; title: string; body: string | null; category: string }[];
  trackers: DisplayTracker[];
  reveal: RevealItem[] | null;
  next_token: string | null;
} | null;