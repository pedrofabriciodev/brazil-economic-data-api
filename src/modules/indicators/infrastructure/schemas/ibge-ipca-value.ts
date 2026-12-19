type IpcaValue =
  { kind: 'numeric'; value: string } | { kind: 'marker'; raw: string };

const decimalPattern = /^-?\d+(?:\.\d+)?$/;

export function parseIpcaValue(raw: string): IpcaValue {
  if (decimalPattern.test(raw)) {
    return { kind: 'numeric', value: raw };
  }

  return { kind: 'marker', raw };
}
