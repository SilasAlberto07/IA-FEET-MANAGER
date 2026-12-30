# Segurança

## Login

- Senhas com scrypt e sal aleatório, mínimo de 12 caracteres.
- Sessão de 12 horas em cookie `HttpOnly` e `SameSite=Strict`; em produção também `Secure` e com prefixo `__Host-`.
- O banco guarda só o hash do token.
- Máximo de 10 tentativas por minuto por endereço IP, no login e no código de ativação.
- A resposta é a mesma para senha errada e e-mail inexistente.

### Diretor

Cria o próprio login na tela de primeiro acesso, que só funciona no computador de desenvolvimento, sem o modo celular, e só enquanto não existe diretor. Em produção, usa-se `npm run db:bootstrap`. Quem esquecer a senha usa **Esqueci minha senha** na tela de entrada:

1. O código de 6 números vai para o e-mail cadastrado. A resposta é igual para e-mail que não existe.
2. Vale 15 minutos, com até 5 tentativas e 5 códigos por hora. Só o último vale. O banco guarda só o hash.
3. O código certo libera, uma única vez, a tela de nova senha. Trocar encerra as outras sessões e envia um aviso por e-mail.

O envio precisa de um e-mail configurado em `Configurar e-mail.bat`, que grava `SMTP_*` em `.env.development`. A proteção do login passa a depender também da proteção desse e-mail. Sem e-mail, resta `Esqueci minha senha.bat`, no próprio computador: pede um login novo e não apaga dados.

### Dono da empresa

Não tem senha. Entra em aparelhos ativados pelo diretor de duas formas:

- **Código:** 8 caracteres, uso único, 30 minutos. O banco guarda só o hash, e um código novo cancela o anterior.
- **Este aparelho é do dono:** o diretor entra no aparelho dele e o entrega. A sessão do diretor termina ali.

O aparelho fica ativo por 180 dias desde o último uso. **Quem estiver com o aparelho desbloqueado age como o dono, inclusive aprovando pagamentos.** Se for perdido, use Desconectar em Configurações: o acesso acaba na hora.

## Permissões

O servidor decide; esconder um botão é só conveniência. Cada rota declara uma permissão, e o servidor nem inicia se alguma rota da API esquecer. Papel e permissões são lidos do banco a cada pedido, então retirar um acesso vale na hora.

Só duas pessoas têm acesso: o diretor e o dono da empresa, os dois com acesso a tudo. A auditoria registra quem fez cada ação. Os papéis de gerente e consulta existem no código, para o caso de outra locadora usar o sistema, mas ninguém os usa.

A lista completa está em `packages/shared/src/permissions.ts`. Ela é gravada no banco quando a empresa é criada: mudar o arquivo depois exige uma migração, como a `0003` fez com `simulation:run`.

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

- Verificação em duas etapas.
- Limite de tentativas compartilhado, se houver mais de um servidor (hoje fica na memória).
- Usuário do banco com acesso mínimo: o dono das tabelas ainda consegue remover a proteção da auditoria.
- Backup, HTTPS e hospedagem.
- Política de retenção e privacidade de dados de clientes nos EUA: TBD, com orientação jurídica.
