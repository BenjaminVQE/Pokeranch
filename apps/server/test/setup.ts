import { WORLD } from '@pokeranch/shared';

// The suites create far more players than a real kingdom holds (about 30 with the real spacing between cities): they use a
// tight spacing so that everybody stays in the first kingdom. The spacing itself is covered by the shared tests.
(WORLD as { spacing: number }).spacing = 14;
