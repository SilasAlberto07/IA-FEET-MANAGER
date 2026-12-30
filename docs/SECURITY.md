# Segurança

## Login

- Senhas com scrypt e sal aleatório, mínimo de 12 caracteres.
- Sessão de 12 horas em cookie `HttpOnly` e `SameSite=Strict`; em produção também `Secure` e com prefixo `__Host-`.
- O banco guarda só o hash do token.
- Máximo de 10 tentativas de login por minuto por endereço IP.
- A resposta é a mesma para senha errada e e-mail inexistente.

## Permissões

O servidor decide; esconder um botão é só conveniência. Cada rota declara uma permissão, e o servidor nem inicia se alguma rota da API esquecer. Papel e permissões são lidos do banco a cada pedido, então retirar um acesso vale na hora.

| Papel (proposta, TBD) | Acesso |
|---|---|
| Proprietário | Tudo |
| Gerente | Tudo, menos decidir aprovações, auditoria e configurações |
| Consulta | Painel, frota, reservas (sem nome do cliente), manutenção e as próprias notificações |

A lista completa está em `packages/shared/src/permissions.ts`. Ela é gravada no banco quando a empresa é criada: mudar o arquivo depois exige uma migração.

## Outras proteções

- Pedidos de alteração vindos de outro site são recusados.
- Cabeçalhos de segurança com Helmet, incluindo política de conteúdo (CSP).
- Consultas SQL sempre com parâmetros.
- A posição dos carros alugados exige também a permissão de ver clientes, porque revela onde o cliente está.
- Conversas e notificações só são vistas pelo próprio usuário.

## Segredos

- Ficam em `.env.*`, ignorados pelo Git. Só os `.example`, sem valores reais, vão para o repositório.
- Nenhum segredo vai para `apps/web`. Não crie variáveis `VITE_` com segredos: o Vite as publica no navegador.
- `integration_configurations.secret_ref` guarda o **nome** da variável, nunca o valor.

## Pendente antes de usar dados reais

- Recuperação e troca de senha, e verificação em duas etapas.
- Tela de gestão de usuários.
- Limite de tentativas compartilhado, se houver mais de um servidor (hoje fica na memória).
- Usuário do banco com acesso mínimo: o dono das tabelas ainda consegue remover a proteção da auditoria.
- Backup, HTTPS e hospedagem.
- Política de retenção e privacidade de dados de clientes nos EUA: TBD, com orientação jurídica.
