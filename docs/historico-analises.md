# Histórico das análises do sistema (setor de projetos)

Cada análise é um arquivo de slides com prints e anotações da equipe. Este arquivo registra o que foi pedido e o que foi feito.

## Rev 01 (estudo de planta baixa)
Feita e publicada (commit `d803850`): novo projeto, etapas 01 a 06, campos de informação no checklist, agenda de reuniões, banco de projetos, 50 MB nos anexos, campos de Perfil A.

## Rev 02, 03 e 04 (dezembro/2026)

| # | Pedido | Situação |
|---|---|---|
| R2.1 | Cronômetro e horas por atividade e por item | Feito: o tempo de cada item é calculado pelas marcações; o cronômetro liga sozinho ao marcar o primeiro item; fecha no último movimento se a pessoa ficar parada 15 min. Lançamento à mão continua para corrigir. |
| R2.2 | Janela da reunião (início e fim previstos) e aviso técnico | Feito (campo `agenda_fim`, migration 0028; o calendário mostra "às 16:30 até 17:30"). Avisos “rode atualizar_…” viraram mensagem simples. |
| R2.3 | Criar novas etapas; tirar Entra/Sai/Regra do cartão | Feito: botão “+ Adicionar etapa (cliente pediu alteração)” volta o estudo e refaz agendamento e apresentação. Entra/Sai/Regra ficam só na página Fluxo. Etapas totalmente livres: pendente. |
| R2.4 | Excluir documentos | Feito (equipe que vê o projeto; migration 0028). |
| R2.5 | Interiores esquemático com IA e com render profissional | Feito no Novo projeto, no catálogo e na etiqueta do projeto (`interiores_tipos`). |
| R2.6 | Etapas conforme o tipo de aprovação | Parcial: ampliação e regularização já tinham regras. As sequências de averbação, unificação, desmembramento e viabilidade dependem de confirmação. |
| R2.7 | Aviso “rode atualizar_0021.sql” | Resolvido com a atualização do banco; mensagem simples no app. |
| R2.8 | Lápis do projeto abre informações do cliente | Feito: o lápis abre o nome e o botão “Editar todas as informações do cliente”. |
| R2.9 | Campo para o número da matrícula | Feito (grava em `obra_matricula`). |
| R3.1 | “Minhas tarefas agora”: 1 por projeto; tarefa manual | Feito: uma atividade por projeto; “Tarefas avulsas” com data, projeto opcional, responsável e repetir toda semana (tabela `tarefas_avulsas`). |
| R3.2 | Fases em dois lugares | Feito: o painel mostra só o resumo por fase; o quadro fica em Projetos. |
| R3.3 | Por projeto só em andamento; diferenciar de Checklists | Feito: Por projeto abre só a atividade aberta (próximas e pendências ficam recolhidas); Checklists virou lista corrida de itens. |
| R3.4 | Lista: 1 por projeto | Feito, com seta para ver as próximas etapas. |
| R3.5 | Quadro: Agora, A seguir, Pendências | Feito. |
| R3.6 | Kanban: Concluídas, Fazendo, A fazer, Aguardando | Feito. |
| R4.1 | Data e versão do aceite só no envio; “Data do aceite oficializado” na assinatura | Feito (a data entra sozinha ao marcar). |
| R4.2 | Tirar “Projeto preliminar — fachada (sem salvamento)” | Feito: documentos sem arquivo a salvar não aparecem. |
| R4.3 | Ordem agendamento → apresentação | Feito: não conclui uma etapa antes das anteriores. |
| R4.4 | Aceite só na etapa de aceite; “Fachada aprovada” | Feito para projetos novos (migration 0028 + protocolos); projetos já abertos mantêm as tarefas que têm. |
| R4.5 | Atividade recente com a etapa | Feito. |

## Automações incluídas
- Cronômetro liga ao marcar item e fecha no último movimento quando a pessoa fica parada.
- Tempo por item calculado pelas marcações.
- Data do aceite preenchida ao marcar.
- Tarefa semanal se renova ao concluir.
- Horas por etapa: botão “Usar a média realizada”.
