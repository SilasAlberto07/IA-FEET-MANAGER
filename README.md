# AI Fleet Manager

Fase 1: fundação. Funciona em **DEMO MODE**: todos os dados operacionais são fictícios.

## Começar

No Windows, dê dois cliques em `Iniciar.bat`. Ele instala, prepara o banco e abre o sistema. Ou use os comandos:

Para abrir no celular, no mesmo Wi-Fi, feche o `Iniciar.bat` e use `Testar no celular.bat`. Só para teste com dados demo: a conexão não é criptografada.

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo. Na pasta do projeto:

```
npm install
npm run setup
npm run dev
```

Abra http://localhost:5173. Na primeira vez, a tela pede para criar o seu login de diretor. Para recuperar a senha por e-mail, configure uma vez o `Configurar e-mail.bat`. Sem isso, use `Esqueci minha senha.bat`.

| Comando | O que faz |
|---|---|
| `npm run dev` | Liga o sistema para desenvolvimento |
| `npm test` | Roda os testes automáticos |
| `npm run typecheck` | Confere os tipos do TypeScript |
| `npm run build` | Compila as telas para produção |
| `npm run db:reset` | Apaga o banco de desenvolvimento e recria os dados demo. Pare o `npm run dev` antes |

## Documentos

- [VISAO.md](docs/VISAO.md): a finalidade do sistema, nas palavras de Silas
- [PROJECT.md](docs/PROJECT.md): o que é o produto e o que está TBD
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): como as partes se encaixam
- [DATABASE.md](docs/DATABASE.md): tabelas e instalação do banco
- [SECURITY.md](docs/SECURITY.md): login, permissões e segredos
- [INTEGRATIONS.md](docs/INTEGRATIONS.md): fonte dos dados
- [AI_ORGANIZATION.md](docs/AI_ORGANIZATION.md): agentes de IA
- [ROADMAP.md](docs/ROADMAP.md): estado atual e próximos passos
