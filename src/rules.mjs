// No user-supplied word ever enters a Knolo search.
export const RULES = {
  profile: {
    query: 'exact token scoring',
    directive: 'profile = tokens-exact-unit-v1',
  },
  attribution: {
    query: 'unanimous operation attribution',
    directive: 'operation = unanimous',
  },
  location: {
    query: 'counterpart location test',
    directive: 'location = unique-edge',
  },
  block: {
    query: 'mandatory span boundaries',
    directive: 'span = consecutive-mandatory',
  },
  support: {
    query: 'exact path multiplicity',
    directive: 'support = integer-count',
  },
  scope: {
    query: 'acoustic evidence boundary',
    directive: 'speech = abstain',
  },
};
