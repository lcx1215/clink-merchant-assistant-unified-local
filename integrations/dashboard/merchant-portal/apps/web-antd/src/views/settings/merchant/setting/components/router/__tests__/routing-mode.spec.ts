import { describe, expect, it } from 'vitest';

import { resolveRoutingDisplayMode } from '../routing-mode';

describe('resolveRoutingDisplayMode', () => {
  it('always renders visual-only mode even when backend still returns legacy modes', () => {
    expect(resolveRoutingDisplayMode('classic')).toEqual({
      configuredMode: 'visual',
      viewMode: 'visual',
    });
    expect(resolveRoutingDisplayMode('mixed')).toEqual({
      configuredMode: 'visual',
      viewMode: 'visual',
    });
    expect(resolveRoutingDisplayMode('visual')).toEqual({
      configuredMode: 'visual',
      viewMode: 'visual',
    });
    expect(resolveRoutingDisplayMode()).toEqual({
      configuredMode: 'visual',
      viewMode: 'visual',
    });
  });
});
