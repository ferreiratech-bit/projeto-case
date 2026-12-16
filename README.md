# CASE VIVER · CASE ILHA VERDE

Painel administrativo do **Complexo Ambiental Sustentável e Educacional**, com áreas para o Case Viver, Case Ilha Verde, Case Agro, Case Água e o ponto comercial Emporio.

## Iniciar no computador

O Node.js já instalado é suficiente — não é necessário baixar pacotes.

1. Abra um terminal na pasta `projeto-case`.
2. Execute `npm run start`.
3. Abra `http://127.0.0.1:4173` no navegador.
4. Os registros ficam centralizados em `case-data.json`; rascunhos de formulários também são guardados imediatamente no navegador e enviados ao servidor em seguida. Ao abrir, o painel recalcula fechamentos semanais pelas escalas e impede duplicar o mesmo colaborador, data e turno.
5. Em outro computador da mesma rede, abra `http://IP-DO-SERVIDOR:4173` (descubra o IP com `ipconfig` no Windows). Libere a porta 4173 no firewall do computador servidor se ela for bloqueada.
6. Todos os computadores devem usar exatamente o mesmo endereço IP para evitar cópias locais divergentes.
7. Para parar o site, pressione `Ctrl+C` no terminal.

Também é possível iniciar com `node server.mjs`.

## O que o painel permite

- Criar, editar, acompanhar e excluir visitações com escola, data, horário, situação, participantes e equipe.
- Consultar os roteiros pedagógicos por modalidade e faixa etária, incluindo **Formandos · 9º Ano** e **Formandos · Ensino Médio**, e ajustar nome, duração, ordem e etapas de cada agenda.
- Consultar o PDF original da proposta pedagógica diretamente na capa ou abri-lo em uma nova aba. O arquivo está em `assets/proposta-pedagogica-case.pdf`.
- Planejar visitas individuais por roteiro ou visitas integradas em **dois grupos de até 20 alunos**, alternando entre Case Viver e Case Ilha Verde. O tamanho dos grupos é calculado automaticamente e cada agenda só é salva se as etapas somarem exatamente 240 minutos.
- Consultar as visitas em calendário, abrir rotas de carro no Google Maps e cadastrar a distância informada para cada escola.
- Lançar atividades de manutenção com local, espaço, prazo, situação e responsável.
- Abrir uma página própria para cada eixo e gerenciar seus controles operacionais sem misturar os registros do CASE VIVER com os do CASE AGRO.
- Acessar o módulo independente do Laticínio pelo CASE AGRO, registrando transferências, hora e análises manuais do leite Jersey (acidez, densidade, gordura antes/depois do desnate, sólidos, proteína, lactose, crioscopia e resultados qualitativos), despesas por centro de custo e lotes de leite pasteurizado, queijos, iogurtes e manteiga. Os valores de referência da ficha não são validados automaticamente. O custo mensal de transferência usa os gastos da pecuária leiteira divididos pelos litros liberados; custos comuns ficam sem rateio automático até que um critério seja definido.
- O diagnóstico técnico do processo compara temperaturas, tempo, fosfatase e peroxidase com a referência interna do memorial econômico-sanitário do CASE AGRO. A origem é exibida no resultado e a validação oficial permanece pendente.
- Manter visitações e equipamentos nas unidades correspondentes; a página do CASE AGRO é voltada à produção e não exibe esses controles.
- Lançar colaboradores por dia na escala semanal, com turno, valor automático e assinatura: R$ 150,00 integral ou R$ 75,00 1/2 turno; para motoristas, R$ 220,00 integral ou R$ 110,00 1/2 turno. O total da semana soma os lançamentos no período selecionado; ao editar ou excluir lançamentos de uma semana fechada, o fechamento e os relatórios são recalculados com os valores atuais.
- Registrar compras de ingredientes e utensílios de produção ou de itens de limpeza e higiene em categorias separadas, por data, quantidade, unidade, valor unitário e valor total. Os lançamentos existentes permanecem intactos e podem ser separados manualmente. A estimativa de custos da produção não inclui itens de limpeza e higiene; o acompanhamento do rendimento será uma etapa posterior.
- Gerenciar uma biblioteca de escolas, espaços, equipamentos e veículos. Na aba de veículos, consultar os 18 turnos detalhados importados da planilha de novembro/2026 e estimar custos por viagem, escola e aluno com parâmetros editáveis; visitas concluídas cadastradas no sistema também são listadas separadamente por origem.
- Gerar relatórios por área e período, incluindo um relatório acumulado dos fechamentos semanais, lançamentos de Compras/Produção e estimativa de custos operacionais dos veículos, com custo total, impressão e exportação CSV.
- Exportar uma cópia dos dados em JSON e restaurá-la no navegador.

## Cuidados e limites desta primeira versão

- Os registros são salvos centralmente no arquivo `case-data.json` do servidor. O navegador mantém apenas uma cópia de segurança local. Não há autenticação ou controle de acesso por senha; mantenha o endereço somente na rede privada e não publique o servidor diretamente na internet.
- Google Maps abre o trajeto no serviço do Google. **Não** usa uma chave ou API paga e não calcula distâncias automaticamente; a distância pode ser consultada no mapa e registrada manualmente para orientar o planejamento.
- Os dados de Compras/Produção representam compras e custos de ingredientes, utensílios e itens de limpeza e higiene lançados manualmente; não constituem lançamento contábil automatizado nem registram ainda o rendimento dos produtos. O cardápio e os colaboradores começam sem nomes ou itens pré-carregados.
- Os roteiros têm agendas iniciais de 240 minutos. Os tempos por atividade (exceto a indicação aproximada de 40 minutos para a trilha longa) são sugestões editáveis e devem ser confirmados com a Diretoria. O roteiro integrado de dois grupos tem agenda própria nas configurações.
- O documento pedagógico informa quatro horas de visitação, enquanto os turnos nele descritos (`8h30–12h` e `13h30–17h`) abrangem três horas e meia. Confirme com a Diretoria o horário de funcionamento antes de publicar uma agenda definitiva.
- Antes do primeiro uso, configure os endereços das unidades e das escolas, confira os espaços e os equipamentos, valide a equipe e faça uma cópia de segurança dos dados.

### Rotina de backup e restauração

1. Ao fim de cada dia de lançamentos — e antes de mudanças importantes — abra **Configurações** e clique em **Baixar arquivo JSON**.
2. Guarde o arquivo `.json` em outro local seguro, como uma pasta sincronizada ou unidade externa. Se baixar mais de uma cópia no mesmo dia, renomeie cada uma com data e hora.
3. Para restaurar, primeiro baixe um backup do estado atual. Depois, em **Configurações**, clique em **Restaurar arquivo JSON** e escolha a cópia desejada.
4. Confirme a substituição, aguarde a mensagem de sucesso e confira se o indicador mostra **Dados compartilhados em todos os computadores**. Recarregue o painel e valide os totais e registros principais.
5. A restauração substitui todos os dados atuais; não combina backups. Se faltarem apenas alguns registros, não restaure uma cópia antiga sem antes comparar, pois alterações posteriores podem ser perdidas.

Para uso centralizado por um administrador, com acesso em vários computadores, autenticação e dados compartilhados, será necessária uma etapa posterior de instalação de banco de dados, hospedagem privada e controle de acesso.

## Testes

Execute `npm test` para verificar as agendas pedagógicas e integradas de quatro horas, os cálculos do Laticínio, a divisão de grupos, os cálculos de insumos e custos de veículos, os links do Google Maps e a exportação CSV.
