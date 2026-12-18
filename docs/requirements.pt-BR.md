# Requisitos da Brazil Economic Data API

**Versão para consulta** · Em caso de divergência, prevalece a [versão oficial em inglês](requirements.md).

Este documento descreve o comportamento planejado. Manter os identificadores alinhados nas duas versões. Consultar [Fontes de dados](data-sources.pt-BR.md) para decisões de integração e amostras de respostas.

## Escopo da entrega

O MVP abrange IBGE, Banco Central do Brasil (BCB) e ANP. Desenvolver e testar cada integração de forma incremental, começando pelo IPCA. A primeira versão pública exige as três fontes, consultas históricas com revisões, chaves de API e limites de requisições. Incrementos posteriores poderão incluir outros dados e análises.

As duas modalidades de acesso são gratuitas. O [escopo aprovado do MVP](mvp.pt-BR.md) define os critérios de entrega e as prioridades. As respostas de dados e de erros usam JSON. O frontend web para consumidores fica para uma versão posterior.

## Requisitos funcionais do MVP

### Importações e histórico

- **RF-01** Validar registros oficiais antes de publicá-los. Identificar registros rejeitados e o motivo da rejeição.
- **RF-02** Retornar observações históricas da série selecionada em ordem cronológica.
- **RF-03** Identificar fonte, série, período de referência, unidade e abrangência geográfica aplicável a cada resultado.
- **RF-04** Permitir repetir a mesma importação sem duplicar observações ou revisões.
- **RF-05** Registrar fonte, escopo, início, fim, resultado, contagens e detalhes de falhas de cada tentativa.
- **RF-06** Preservar versões anteriores quando uma observação mudar.
- **RF-07** Retornar por padrão a versão mais recente de cada observação coletada com sucesso.
- **RF-08** Aceitar o corte opcional `asOf` para reconstruir os dados disponíveis na API naquele momento.
- **RF-09** Normalizar datas, unidades, valores numéricos e identificadores geográficos preservando seu significado.
- **RF-10** Informar a última atualização bem-sucedida e o início da cobertura de revisões da série consultada.

### Dados e catálogo

- **RF-11** Disponibilizar a variação percentual mensal do IPCA nacional do IBGE.
- **RF-12** Disponibilizar a meta Selic do Copom (SGS 432) e a Selic efetiva anualizada com base em 252 dias úteis (SGS 1178) como séries diárias distintas em percentual ao ano.
- **RF-13** Disponibilizar as taxas diárias de compra e venda do fechamento PTAX em reais por dólar, a partir da primeira cotação disponível em ou após 01/07/1994.
- **RF-34** Disponibilizar os boletins de abertura e intermediários de USD/BRL disponíveis no dia consultado, com ambas as taxas, tipo de boletim e data e hora da fonte.
- **RF-35** Retornar o boletim USD/BRL coletado com sucesso mais recente pelo horário da cotação, com tipo, data, hora e ambas as taxas. Aplicar o corte `asOf`, quando informado, antes de selecionar o boletim mais recente.
- **RF-14** Disponibilizar preços de revenda da ANP para gasolina C comum e aditivada, etanol hidratado, diesel B S10 e S500, gás natural veicular (GNV) e gás liquefeito de petróleo em botijão de 13 kg (GLP P13).
- **RF-15** Permitir filtros por estado e município conforme disponibilidade. Documentar a cobertura geográfica de cada série.
- **RF-36** Consultar revendedores pesquisados por nome ou CNPJ, incluindo postos e revendas de GLP.
- **RF-37** Consultar o preço de venda ao consumidor por revenda, produto, unidade e data da pesquisa.
- **RF-38** Consultar o histórico por revenda. Carregar inicialmente as observações disponíveis dos cinco anos anteriores e preservá-las à medida que novos dados chegarem.
- **RF-39** Disponibilizar todo o histórico oficial disponível de estatísticas semanais e mensais de revenda por país, região, estado e município, incluindo média, mínimo, máximo e tamanho da amostra quando publicados.
- **RF-40** Filtrar revendedores por bandeira, produto e localização.
- **RF-41** Permitir ordenação por data da pesquisa e por preço para o mesmo produto e unidade.
- **RF-16** Listar séries com definições, frequência, unidades, atribuição da fonte e filtros aceitos.

### REST e acesso

- **RF-17** Aceitar limites inclusivos do período de referência e validá-los conforme a frequência da série.
- **RF-18** Paginar resultados extensos em ordem estável. Aplicar limites de tamanho de página e intervalo consultado.
- **RF-19** Retornar erros consistentes com status HTTP, código estável e mensagem que oriente o consumidor.
- **RF-20** Disponibilizar uma verificação de saúde com informações mínimas sobre o estado do serviço.
- **RF-21** Gerar OpenAPI 3.1 em memória a partir dos schemas Zod e metadados das operações. Disponibilizar as operações públicas pelo Swagger UI em `/api/docs` sem rota dedicada ao download da especificação. Documentar autenticação, cotas, filtros e erros. Aplicar os controles de acesso da API às consultas interativas.
- **RF-22** Permitir consultas anônimas sem cadastro. Aceitar uma chave de API opcional de leitura em cabeçalho. Ambas as modalidades dão acesso aos mesmos dados públicos, inclusive consultas com `asOf` e de combustíveis.
- **RF-23** Aplicar inicialmente 30 requisições por minuto e 1.000 por dia por IP anônimo, e 120 por minuto e 10.000 por dia por consumidor autenticado. Aplicar ambos os limites. Limitar tentativas de autenticação inválidas e documentar as regras para novas tentativas.
- **RF-31** Automatizar o cadastro gratuito por e-mail. Enviar um link de verificação, limitar pedidos repetidos e usar a mesma confirmação pública para endereços novos e cadastrados.
- **RF-32** Exigir comprovação de titularidade do e-mail para rotacionar ou revogar chaves. Documentar como substituir uma chave comprometida.

### Coleta agendada e recuperação de falhas

- **RF-24** Executar importações automaticamente conforme o agendamento definido para o ciclo de publicação de cada fonte.
- **RF-25** Permitir que operadores autorizados reprocessem importações com falha e rastreiem novas tentativas.

## Incrementos após o MVP

- **RF-26** Calcular variações entre períodos comparáveis.
- **RF-27** Calcular valores acumulados segundo a metodologia de cada indicador.
- **RF-28** Comparar indicadores compatíveis em períodos alinhados.
- **RF-29** Calcular estatísticas descritivas das observações selecionadas.
- **RF-30** Listar todas as revisões de uma observação em uma única consulta.
- **RF-33** Após o MVP, oferecer um frontend web que consuma a API pública para que visitantes possam explorar indicadores e consultar séries por período sem escrever código ou criar conta.

## Requisitos de qualidade

- **RNF-01** Servir dados persistidos durante falhas das fontes sem consultar serviços externos durante a requisição.
- **RNF-02** Garantir a unicidade das versões inclusive em importações concorrentes.
- **RNF-03** Verificar respostas, erros e parâmetros conforme a OpenAPI em testes de integração.
- **RNF-04** Exigir HTTPS em produção. Gerar chaves de API e tokens de verificação imprevisíveis. Exibir cada nova chave uma vez e armazenar apenas verificadores seguros para ambos os tipos de segredo. Manter chaves de API fora das URLs. Proteger dados cadastrais e excluir credenciais, links de verificação e endereços pessoais de e-mail de logs, erros e controle de versão. Validar entradas e limitar consultas nas duas modalidades.
- **RNF-05** Preservar a precisão decimal da fonte na importação, persistência e consulta.
- **RNF-06** Rastrear cada versão até a fonte e a importação bem-sucedida.
- **RNF-07** Isolar a interpretação de formatos de cada fonte da lógica de consulta.
- **RNF-08** Executar testes automatizados com amostras controladas independentes das fontes reais.
- **RNF-09** Impedir que lotes incompletos ou com falha substituam dados publicados.
- **RNF-10** Registrar importações, acessos negados e eventos de gestão de chaves em logs estruturados com identificadores de correlação.
- **RNF-11** Documentar e verificar a configuração local a partir de uma cópia limpa do repositório.
- **RNF-12** Medir latência sob carga documentada. Definir metas após estabelecer volume, concorrência e infraestrutura.
- **RNF-13** Preservar a compatibilidade dentro de cada versão pública da API.
- **RNF-14** Verificar que a inclusão de uma fonte preserva contratos e testes das séries existentes.
- **RNF-15** Permitir configurar os quatro valores das cotas sem alterar o código-fonte. Avaliar os valores iniciais com testes de carga e dados de uso antes de ajustá-los.

## Regras de negócio

- **RN-01** Toda observação pertence a uma série oficial e inclui as dimensões necessárias para identificá-la, como produto e localidade.
- **RN-02** Cada observação possui período de referência na frequência da série.
- **RN-03** Repetir o valor vigente não gera revisão.
- **RN-04** Uma mudança gera revisão mesmo quando o novo valor coincide com uma versão antiga.
- **RN-05** No máximo uma versão de cada observação pode estar vigente em determinado instante.
- **RN-06** Omitir `asOf` seleciona a última versão coletada com sucesso de cada observação.
- **RN-07** Usar a data e hora da coleta bem-sucedida para `asOf`. Para AAAA-MM-DD, propõe-se o fim do dia em UTC, limitado ao instante da consulta para o dia atual.
- **RN-08** O período inicial deve anteceder ou coincidir com o final.
- **RN-09** Uma falha no lote preserva os dados anteriores e o instante da última atualização bem-sucedida.
- **RN-10** Distinguir período de referência, publicação oficial quando disponível e instante da coleta. A cobertura de revisões começa na primeira coleta bem-sucedida, inclusive para cargas de períodos antigos.
- **RN-11** Aceitar valores negativos quando a definição da série permitir.
- **RN-12** Distinguir zero de dado ausente.
- **RN-13** Avaliar lacunas conforme o calendário e a frequência de cada série. Não criar cotações para datas sem valor publicado.
- **RN-14** Preservar moeda, unidade e contexto histórico das observações, incluindo mudanças de metodologia aplicáveis.
- **RN-15** Tratar boletins intradiários distintos como observações separadas. Uma correção do mesmo boletim gera uma versão conforme a RN-04.
- **RN-16** Preservar o tipo de boletim da fonte e a precisão integral do horário. Pode haver vários boletins intermediários no mesmo dia.
- **RN-17** Preservar unidade e tamanho da embalagem da fonte. Distinguir litros, metros cúbicos e botijões de 13 kg.
- **RN-18** Preservar os valores agregados publicados pela ANP, a abrangência geográfica, a frequência e a metodologia de ponderação aplicável.
- **RN-19** Identificar a data da pesquisa da ANP para cada preço separadamente do instante de coleta pela API usado em `asOf`.
- **RN-20** Emitir uma chave de API somente após verificar o endereço de e-mail do consumidor.
- **RN-21** Cada token de verificação expira e só pode autorizar sua ação uma vez, inclusive em requisições simultâneas.

## Cenários de aceite do MVP

Usar amostras fictícias para cada fonte. Os números abaixo são valores de teste.

1. Importar uma série por fonte e verificar metadados, precisão e limites do período. Conferir se os filtros de produto e local da ANP excluem observações alheias à consulta.
2. Coletar 0,45, 0,45, 0,47 e 0,45 em quatro dias consecutivos para uma observação. Esperar três versões. O segundo dia retorna 0,45, o terceiro retorna 0,47 e a consulta padrão retorna 0,45.
3. Retornar HTTP 400 para períodos invertidos ou cortes inválidos ou futuros. Retornar coleção vazia para consulta válida sem resultados. Para cortes anteriores à cobertura, informar explicitamente seu início.
4. Repetir a importação em paralelo, interromper um lote e simular indisponibilidade. Verificar unicidade, falhas rastreáveis e acesso aos últimos dados válidos.
5. Executar a mesma consulta pública sem chave e com chave válida. Esperar HTTP 200 e dados idênticos. Esperar HTTP 401 para chave inválida ou revogada. Verificar que visitantes e consumidores com chave não podem realizar ações administrativas.
6. Esgotar cada cota separadamente. Esperar HTTP 429 e `Retry-After`. Verificar que uma chave válida funciona no IP que esgotou a cota anônima e que outros consumidores mantêm suas cotas.
7. Solicitar, rotacionar e revogar uma chave. Verificar acesso com a substituta, rejeição após revogação, bloqueio da gestão de chaves de terceiros e ausência de segredos nos logs.

8. Simular o horário agendado de cada fonte. Verificar se a importação correspondente começa automaticamente e registra o resultado.
9. Simular uma falha de importação. Verificar que uma chave de consumidor não permite iniciar o reprocessamento. Após a recuperação, repetir a importação com o mesmo escopo como operador autorizado. Confirmar o vínculo com a tentativa anterior e a ausência de observações ou revisões duplicadas.
10. Importar um fim de semana com meta Selic e sem taxa efetiva. Preservar a meta e deixar a série efetiva vazia nessas datas.
11. Importar uma abertura, três boletins intermediários e um fechamento, incluindo dois no mesmo segundo. Preservar os cinco. A consulta de fechamento retorna apenas as taxas de fechamento. Reprocessar um boletim anterior mantém a última cotação.
12. Reprocessar uma janela de coleta do BCB com uma correção. Apenas a observação alterada ganha uma versão. Um `asOf` anterior retorna o valor disponível antes da correção.
13. Reimportar arquivos mensais e semestrais sobrepostos. Verificar uma observação por registro idêntico, produtos distintos na mesma revenda e data e preservação do histórico quando avançar a janela inicial de cinco anos.
14. Conferir dados semanais e mensais com amostras da fonte, incluindo uma média estadual ponderada diferente da média simples. Verificar a preservação da unidade do botijão de 13 kg.
15. Abrir `/api/docs` sem cadastro, executar uma consulta pública e verificar a aplicação da cota. Conferir se o navegador recebe apenas operações públicas e exemplos com credenciais fictícias.
16. Solicitar acesso com um endereço novo e outro cadastrado. Verificar respostas equivalentes e limitação de pedidos. Confirmar que nenhuma chave é emitida antes da verificação, após expiração ou por reutilização do link. Usar um link válido em paralelo e verificar um único sucesso.
17. Para cada limite do RF-23, aceitar a última requisição permitida e rejeitar a seguinte com HTTP 429 enquanto a outra cota ainda permite acesso. Verificar a recuperação após a renovação aplicável e repetir com valores configurados diferentes.
18. Conferir se as respostas de dados e os erros da API usam JSON e seguem o contrato gerado. Testar rotação e revogação com e sem comprovação válida de titularidade do e-mail.

## Decisões pendentes

- Verificar as pendências de cada fonte em [Fontes de dados](data-sources.pt-BR.md), incluindo atribuição e condições de reutilização.
- Definir serviço de envio de e-mails, validade dos tokens, limites de pedidos de verificação, janelas e renovação das cotas, limites de consulta, fuso do corte e erros de cobertura.

## Referências de segurança

- [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
- [OWASP API4 — Unrestricted Resource Consumption](https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/)
