export const ipcaMetadata = {
  id: 1737,
  periodicidade: { frequencia: 'mensal' },
  nivelTerritorial: { Administrativo: ['N1'] },
  variaveis: [{ id: 63, unidade: '%' }],
};

export function ipcaObservation(period: string, value: string) {
  return [
    {
      id: '63',
      unidade: '%',
      resultados: [
        {
          series: [
            {
              localidade: { id: '1', nivel: { id: 'N1' } },
              serie: { [period]: value },
            },
          ],
        },
      ],
    },
  ];
}
