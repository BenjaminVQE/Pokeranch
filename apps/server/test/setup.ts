import { WORLD } from '@pokeranch/shared';

// The suites create far more players than a real kingdom holds (about 30 with the real spacing between cities): they use a
// tight spacing so that everybody stays in the first kingdom. The spacing itself is covered by the shared tests.
(WORLD as { spacing: number }).spacing = 14;
// The price of a portal depends on the random places of the cities: free in the suites (wallets are compared before and
// after marches), and set on purpose in the test that covers it.
(WORLD as { portal: { pokedollars: number; baies: number } }).portal = { pokedollars: 0, baies: 0 };
