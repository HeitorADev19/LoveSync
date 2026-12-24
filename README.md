# LoveSync

O LoveSync é uma plataforma para duas pessoas compartilharem rotinas, metas, memórias e finanças em um único espaço.

Projeto full stack focado em autenticação JWT, WebSocket, upload de arquivos, dashboard e integração entre usuários.

## 🎯 Funcionalidades Principais

- **Autenticação JWT**: Sistema seguro de login e autenticação
- **WebSocket**: Comunicação em tempo real entre usuários
- **Upload de Arquivos**: Compartilhamento de fotos e documentos
- **Dashboard**: Visualização centralizada de dados do casal
- **Integração entre Usuários**: Sincronização de informações em tempo real

## 🛠️ Tecnologias

- Full Stack Development
- JWT Authentication
- WebSocket
- File Upload

## Interface PWA

O frontend PWA fica em `Front-End/` e se conecta à API FastAPI para autenticação, perfil, planos, rotina, memórias e despesas. Os dados são carregados e salvos pela API. O nome do espaço é formado automaticamente pelos nomes dos membros, separados por `&`. Uma pessoa pode convidar outra para compartilhar o mesmo espaço usando um QR code ou link de uso único. O convite expira em 24 horas, só aceita uma conta nova e deixa os dados do casal compartilhados. Contas já existentes não são movidas nem mescladas. A API ainda não oferece atualização de planos ou conclusão de rituais; esses controles não são simulados pela interface.

A interface oferece temas claro e escuro; a preferência fica salva no navegador.
O perfil permite atualizar nome de usuário, nome e e-mail; os avatares exibem as iniciais do nome. Novas contas entram com nome de usuário; contas anteriores ainda podem usar o e-mail até definirem um nome de usuário no perfil. O campo de senha permite mostrar ou ocultar o conteúdo.

Por padrão, o frontend usa `http://localhost:8000/api/v1`. Para outro endereço, atualize a meta `api-base-url` em `Front-End/index.html`. Para testar localmente, abra dois terminais na raiz do repositório.

Instale as dependências uma vez, na raiz do repositório:


```powershell
python -m pip install -r requirements.txt
```

No primeiro terminal, ainda na raiz, sirva os arquivos estáticos:

```powershell
python -m http.server 4173 --directory Front-End
```

No segundo, também na raiz, inicie a API com um banco SQLite local e uma chave de desenvolvimento:

No PowerShell, mantenha `-m` entre `python` e `uvicorn`. `--app-dir Back-End` aponta para o pacote da API.

```powershell
$env:DATABASE_URL = "sqlite+aiosqlite:///./Back-End/lovesync-local.db"
$env:JWT_SECRET_KEY = "local-development-secret-change-me"
python -m uvicorn app.main:app --app-dir Back-End --reload --reload-dir Back-End --port 8000
```

Abra `http://localhost:4173` no navegador e crie uma conta ou entre com uma conta existente. Para instalar a PWA, use um navegador compatível em `localhost` ou HTTPS. O token de acesso fica no armazenamento local do navegador; os dados do casal ficam no banco de dados do backend. A chave de exemplo serve apenas para desenvolvimento local.

Depois do cadastro, use **Convidar a outra pessoa** no menu lateral para gerar o QR code. A outra pessoa deve escanear o QR ou abrir o link e criar uma conta nova; assim, os dois usuários passam a ver os dados do mesmo espaço. Gerar um novo convite invalida o anterior. Para convidar outro dispositivo na rede local, abra o frontend pelo endereço IP do computador (não por `localhost`) e configure a API conforme as instruções abaixo.

O gerador de QR code roda localmente na API; a dependência `qrcode[pil]` é instalada pelo comando de dependências acima. Não é necessário enviar o link para um serviço externo para criar a imagem.

### Consultar o banco de dados

No modo local descrito acima, a API usa SQLite no arquivo `Back-End/lovesync-local.db`. Abra esse arquivo com o [DB Browser for SQLite](https://sqlitebrowser.org/), escolha **Open Database** e navegue pela aba **Browse Data** para ver as tabelas. Na aba **Execute SQL**, por exemplo, consulte usuários e espaços:

```sql
SELECT id, username, full_name, email, couple_id FROM users;
SELECT id, name, created_at FROM couples;
```

O SQLite é criado automaticamente quando a API inicia. Se você configurou outro `DATABASE_URL`, confira esse valor para localizar o arquivo efetivamente usado. As senhas são armazenadas como hashes, não como texto legível.

Ao usar `Back-End/docker-compose.yml`, o banco é PostgreSQL, não SQLite. Conecte-se com uma ferramenta como DBeaver ou pgAdmin usando `localhost:5432`; o nome do banco e as credenciais são os definidos em `Back-End/.env` ou os valores padrão no `docker-compose.yml`.

### Acessar pelo celular na mesma rede Wi-Fi

1. No computador, execute `ipconfig` e anote o endereço IPv4 da rede Wi-Fi.
2. Em `Front-End/index.html`, altere `api-base-url` para `http://IP-DO-COMPUTADOR:8000/api/v1`, usando o endereço IPv4 encontrado.
3. Inicie o frontend aceitando conexões da rede:

   ```powershell
   python -m http.server 4173 --bind 0.0.0.0 --directory Front-End
   ```

4. Inicie o backend com `--host 0.0.0.0`:

   ```powershell
   $env:DATABASE_URL = "sqlite+aiosqlite:///./Back-End/lovesync-local.db"
   $env:JWT_SECRET_KEY = "local-development-secret-change-me"
   python -m uvicorn app.main:app --app-dir Back-End --host 0.0.0.0 --reload --reload-dir Back-End --port 8000
   ```

5. Se o Windows Firewall perguntar, permita o acesso em redes privadas. No celular, conectado à mesma rede Wi-Fi, abra `http://IP-DO-COMPUTADOR:4173`.
`http://192.168.15.4:4173`
Esse acesso pela rede local serve para testar a interface, mas HTTP com endereço IP não permite instalar uma PWA com service worker. Para instalar no celular, publique o frontend e a API em endereços HTTPS e atualize `api-base-url` com o endereço HTTPS da API.

### Publicar no GitHub Pages

O workflow `.github/workflows/deploy-pages.yml` publica automaticamente o conteúdo de `Front-End/` no GitHub Pages quando há push para `main` ou quando o workflow é iniciado manualmente. Os arquivos `index.html`, `manifest.webmanifest`, `sw.js` e os ícones ficam juntos na raiz publicada; os caminhos relativos permitem que o site funcione no endereço do repositório, inclusive no subcaminho `/LoveSync/`.

No GitHub, abra **Settings → Pages** e selecione **GitHub Actions** como fonte de publicação. Para habilitar login e dados, primeiro publique o backend FastAPI em um serviço com HTTPS e crie a variável de repositório `LOVESYNC_API_BASE_URL` em **Settings → Secrets and variables → Actions → Variables**, com o endereço completo da API, por exemplo `https://api.seudominio.com/api/v1`. O workflow injeta esse endereço no site. Sem essa variável, o frontend ainda é publicado, mas a API permanece desativada e o login não funciona.

O GitHub Pages hospeda somente arquivos estáticos; ele não executa o FastAPI nem guarda o banco de dados. Mantenha `JWT_SECRET_KEY` e as credenciais do banco somente nas variáveis de ambiente do serviço que hospedar o backend. Depois de configurar o Pages e a API, faça push para `main` ou execute **Deploy LoveSync to GitHub Pages** na aba **Actions**.

## 📝 Licença

Este projeto é desenvolvido como parte da iniciativa LoveSync.
