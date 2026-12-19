/** The sentence said once after an update that added rules. */
export const newRulesNotice = (n: number): string =>
  `Filters updated: ${n} new ${n === 1 ? 'rule' : 'rules'}, review ${n === 1 ? 'it' : 'them'} in the Accessibility manager.`;
