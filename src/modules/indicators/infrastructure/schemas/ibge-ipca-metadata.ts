import { z } from 'zod';

const ibgeIpcaMetadataSchema = z.object({
  id: z.literal(1737),
  periodicidade: z.object({
    frequencia: z.literal('mensal'),
  }),
  nivelTerritorial: z.object({
    Administrativo: z.array(z.string()),
  }),
  variaveis: z.array(
    z.object({
      id: z.number().int(),
      unidade: z.string(),
    }),
  ),
});

export function validateIpcaMetadata(payload: unknown): void {
  const metadata = ibgeIpcaMetadataSchema.parse(payload);

  if (!metadata.nivelTerritorial.Administrativo.includes('N1')) {
    throw new Error('IBGE table 1737 does not include national coverage (N1).');
  }

  const monthlyChange = metadata.variaveis.find(
    (variable) => variable.id === 63,
  );

  if (!monthlyChange || monthlyChange.unidade !== '%') {
    throw new Error('Expected IBGE variable 63 with unit % in table 1737.');
  }
}
