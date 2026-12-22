// A boolean expression tree for rule builders (ExprBuilder): groups joined by AND (all) or OR
// (any), optionally negated, with conditions as leaves. A condition has a kind and values that mean
// any-of. The same shape is stored by the engine (waypointmu widgetset Node).

export interface ExprCondition {
  kind: string;
  values: string[];
  not?: boolean;
  /** text conditions: the values are patterns */
  regex?: boolean;
  /** world conditions: the names the values had when chosen, parallel to values */
  labels?: string[];
}
export interface ExprGroup {
  op: 'all' | 'any';
  not?: boolean;
  items: ExprNode[];
}
export type ExprNode = ExprCondition | ExprGroup;

export type Tri = 'yes' | 'no' | 'unknown';

export interface ExprOption {
  value: string;
  label: string;
  /** shorter, for sentences */
  short?: string;
  group?: string;
}

/** What the builder needs to know about one kind of condition. F is the facts a test is run against. */
export interface ConditionKind<F = unknown> {
  kind: string;
  /** the menu text: "The game sends a message" */
  label: string;
  editor: 'tags' | 'multi' | 'lines';
  /** multi: the choices */
  options?: ExprOption[];
  /** multi: values outside options may be typed */
  allowCustom?: boolean;
  placeholder?: string;
  /** operators that apply (text: contains / matches a pattern); the one chosen sets `regex` */
  operators?: { id: 'is' | 'regex'; label: string }[];
  /** the condition in plain words, including its NOT: "the game sends Room.Info" */
  phrase(c: ExprCondition): string;
  /** what is wrong with the condition ('' when nothing); asked as the player types */
  problem?(c: ExprCondition): string;
  /** whether the condition holds for the test facts */
  test?(c: ExprCondition, facts: F): Tri;
  /** a positive match of this kind wins over a "never" expression (an exact world) */
  explicit?: boolean;
  /** a negation of this kind is meaningless (a line of text) */
  noNot?: boolean;
}

export interface ExprRecipe {
  id: string;
  label: string;
  build(): ExprNode;
}

export const MAX_DEPTH = 6;
export const MAX_NODES = 64;
