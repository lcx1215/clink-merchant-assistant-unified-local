import type { RoutingVisualFlowMode } from './api/strategy-type';

export interface RoutingDisplayMode {
  configuredMode: RoutingVisualFlowMode;
  viewMode: 'visual';
}

export function resolveRoutingDisplayMode(
  _effectiveMode?: RoutingVisualFlowMode | string,
): RoutingDisplayMode {
  // Routing has migrated to visual-only; legacy backend values must not reopen the classic editor.
  return {
    configuredMode: 'visual',
    viewMode: 'visual',
  };
}
