# Publicação nas Lojas — Adivinha? (Apple App Store & Google Play)

Este guia descreve como compilar, assinar e publicar o aplicativo **Adivinha?** (`br.ia.curio.adivinha`) usando o mesmo código React + Capacitor 7 do frontend.

---

## 1. Preparação Geral (Web + Mobile Sync)

Sempre que houver alterações no frontend, gere o bundle apontando para a URL pública da sua API e sincronize com os projetos nativos:

```bash
cd frontend
npm install
VITE_API_BASE_URL=https://seu-dominio.com npm run build
npx cap sync
```

---

## 2. Google Play Store (Android `.aab` — API 36 / Android 16)

### Ativos de loja versionados (`mobile/play-store-assets/`)
- **Ícone da loja (`512×512`):** `mobile/play-store-assets/icon-512x512.png`
- **Gráfico de recursos (`1024×500`):** `mobile/play-store-assets/feature-graphic-1024x500.png`
- **Capturas de tela (`1080×1920`, 5 imagens):** `mobile/play-store-assets/screenshots/01-inicio.png` ... `05-pagina-publica.png`

> Arquivos sensíveis de assinatura (`.jks`, `keystore.properties`, `local.properties`) e binários gerados (`.aab`, `.apk`) são ignorados pelo `.gitignore` e nunca devem ser enviados ao repositório.

### Criar a Keystore de Upload (primeira vez)
1. Gere sua keystore privada em `mobile/secrets/adivinha-upload.jks`:
   ```bash
   mkdir -p mobile/secrets
   keytool -genkeypair -v \
     -keystore mobile/secrets/adivinha-upload.jks \
     -alias advinha-upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Crie `frontend/android/keystore.properties` (`chmod 600`):
   ```properties
   storeFile=../../../mobile/secrets/adivinha-upload.jks
   storePassword=SUA_SENHA_KEYSTORE
   keyAlias=adivinha-upload
   keyPassword=SUA_SENHA_CHAVE
   ```
3. Configure o caminho do Android SDK em `frontend/android/local.properties`:
   ```properties
   sdk.dir=/caminho/para/Android/Sdk
   ```
4. **Anote e guarde uma cópia externa segura** de `adivinha-upload.jks` e das senhas. Impressão digital pública de referência: `<SEU_SHA256_UPLOAD>`.

### Compilar e assinar o `.aab` (com JDK 21)
1. Ao publicar atualizações futuras, incremente `versionCode` (+1) e `versionName` em `frontend/android/app/build.gradle`.
2. Compile o pacote apontando `$JAVA_HOME` para um **JDK 21** e `$ANDROID_HOME` / `local.properties` para o Android SDK:
   ```bash
   cd frontend
   VITE_API_BASE_URL=https://seu-dominio.com npm run build
   npx cap sync android
   cd android
   JAVA_HOME=/caminho/para/jdk-21 PATH="$JAVA_HOME/bin:$PATH" ./gradlew bundleRelease --no-daemon
   "$JAVA_HOME/bin/jarsigner" -verify app/build/outputs/bundle/release/app-release.aab
   ```
3. O arquivo final assinado fica em `frontend/android/app/build/outputs/bundle/release/app-release.aab`. Se desejar, copie para `mobile/play-store-assets/adivinha-v1.0.0-release.aab` antes do upload na Play Console.

### Ativar Android App Links após o 1º upload
1. No Play Console, acesse **Testar e lançar → Configuração → Assinatura de apps**.
2. Copie o **SHA-256 do certificado da chave de assinatura do app** (gerado pelo *Play App Signing*).
3. Adicione em `ANDROID_SHA256_FINGERPRINT=` no arquivo `.env` do servidor (separados por vírgula se incluir mais de uma chave) e reinicie o contêiner:
   `docker compose up -d --no-deps advinha`
4. Verifique em `https://seu-dominio.com/.well-known/assetlinks.json`.

---

## 3. Apple App Store (MacBook + Xcode)

1. Copie ou clone o repositório no **MacBook** e instale dependências (Node 20+, CocoaPods e Xcode):
   ```bash
   cd frontend
   npm install
   VITE_API_BASE_URL=https://seu-dominio.com npm run build
   npx cap sync ios
   npx cap open ios
   ```
2. No **Xcode**:
   - Selecione o target **`App`** → aba **Signing & Capabilities**.
   - Selecione seu **Team** (Apple Developer Program) e confira o Bundle Identifier **`br.ia.curio.adivinha`**.
   - Adicione a capability **Associated Domains** com:
     `applinks:seu-dominio.com`
   - Preencha `APPLE_TEAM_ID=<SEU_TEAM_ID>` no arquivo `.env` do servidor e reinicie o serviço `advinha` para ativar `/.well-known/apple-app-site-association`.
3. Para gerar e enviar à App Store:
   - Menu **Product → Destination → Any iOS Device (arm64)**.
   - Menu **Product → Archive**.
   - Na janela **Organizer**, clique em **Distribute App → App Store Connect → Upload**.
4. No **App Store Connect**:
   - URL da Política de Privacidade: `/privacidade`
   - URL de Suporte: `/termos`
   - Exclusão de conta: implementada nativamente no app e na web em `/perfil` (`DELETE /api/auth/me`).
   - App Privacy: informar coleta opcional/condicional de Nome, E-mail e Telefone para funcionalidade do app e notificações, além de visualizações de página agregadas caso habilite o Matomo (`VITE_MATOMO_ENABLED`).
