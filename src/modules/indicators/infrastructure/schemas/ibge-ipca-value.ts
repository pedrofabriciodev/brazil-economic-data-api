import { decimalText } from '../../../../shared/data/provider-formats.js';
type IpcaValue =
  { kind: 'numeric'; value: string } | { kind: 'marker'; raw: string };

export function parseIpcaValue(raw: string): IpcaValue {
  if (decimalText.test(raw)) {
    return { kind: 'numeric', value: raw };
  }

  return { kind: 'marker', raw };
}
