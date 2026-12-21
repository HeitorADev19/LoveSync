# LoveSync

O LoveSync é uma plataforma desenvolvida para ajudar casais a organizarem sua rotina, finanças, metas e memórias em um único lugar.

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

O frontend PWA fica em `Front-End/` e se conecta à API FastAPI para autenticação, perfil, planos, rotina, memórias e despesas. Os dados são carregados e salvos pela API. O cadastro cria um usuário e um novo espaço de casal; o backend ainda não oferece convite para adicionar o segundo parceiro. A API também não oferece atualização de planos ou conclusão de rituais; esses controles não são simulados pela interface.

A interface oferece temas claro e escuro; a preferência fica salva no navegador.
O perfil permite atualizar nome e e-mail; os avatares exibem as iniciais do nome.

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

Se o terminal for o CMD do Windows (prompt começando com `C:\...>`), use `set` para configurar as variáveis e execute o comando completo, incluindo `app.main:app`:

```bat
set DATABASE_URL=sqlite+aiosqlite:///./Back-End/lovesync-local.db
set JWT_SECRET_KEY=local-development-secret-change-me
python -m uvicorn app.main:app --app-dir Back-End --reload --reload-dir Back-End --port 8000
```

Abra `http://localhost:4173` no navegador e crie uma conta ou entre com uma conta existente. Para instalar a PWA, use um navegador compatível em `localhost` ou HTTPS. O token de acesso fica no armazenamento local do navegador; os dados do casal ficam no banco de dados do backend. A chave de exemplo serve apenas para desenvolvimento local.

### Acessar pelo celular na mesma rede Wi-Fi

1. No computador, execute `ipconfig` e anote o endereço IPv4 da rede Wi-Fi.
2. Em `Front-End/index.html`, altere `api-base-url` para `http://IP-DO-COMPUTADOR:8000/api/v1`, usando o endereço IPv4 encontrado.
3. Inicie o frontend aceitando conexões da rede:

   ```powershell
   python -m http.server 4173 --bind 0.0.0.0 --directory Front-End
   ```

4. Inicie o backend com `--host 0.0.0.0`:

   ```powershell
   python -m uvicorn app.main:app --app-dir Back-End --host 0.0.0.0 --reload --reload-dir Back-End --port 8000
   ```

5. Se o Windows Firewall perguntar, permita o acesso em redes privadas. No celular, conectado à mesma rede Wi-Fi, abra `http://IP-DO-COMPUTADOR:4173`.

Esse acesso pela rede local serve para testar a interface, mas HTTP com endereço IP não permite instalar uma PWA com service worker. Para instalar no celular, publique o frontend e a API em endereços HTTPS e atualize `api-base-url` com o endereço HTTPS da API.

## 📝 Licença

Este projeto é desenvolvido como parte da iniciativa LoveSync.
