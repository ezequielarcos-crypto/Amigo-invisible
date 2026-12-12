# 🎁 Amigo Invisible

Web app para sortear el amigo invisible desde el celular:

1. **El organizador crea el sorteo** (nombre, presupuesto y lista de participantes) y comparte el link (por ejemplo, al grupo de WhatsApp).
2. **Cada persona abre el link y elige quién es.** Crea un PIN de 4 números.
3. **El resto de los nombres va a una bolsa y se mezclan.**
4. **Empieza a girar la ruleta** y la persona aprieta **¡FRENAR!**: sale un nombre al azar.
5. El resultado queda guardado en la base de datos. Si la persona vuelve a abrir el link en el mismo celular, ve su resultado; desde otro celular lo puede ver con su PIN.

El organizador tiene un panel (`#/s/<id>/admin`) donde ve quién ya sorteó, **sin ver a quién le tocó cada uno**.

### Reglas del sorteo
- Nadie se puede sacar a sí mismo.
- Cada nombre sale una sola vez.
- El sorteo nunca se traba: el algoritmo evita que el último en sortear quede solo con su propio nombre.
- Si dos personas frenan la ruleta al mismo tiempo, una transacción de Firestore garantiza que no les toque el mismo nombre.

## Estructura

```
public/
  index.html          página
  styles.css          estilos (mobile first)
  app.js              pantallas, bolsa y ruleta
  store.js            lógica del sorteo + base de datos (Firestore o modo demo)
  firebase-config.js  ← acá va tu configuración de Firebase
firestore.rules       reglas de seguridad de la base de datos
firebase.json         configuración de Firebase Hosting
```

No necesita compilar nada: son archivos estáticos.

## Probar en tu compu (modo demo)

Sin configurar Firebase, la app funciona en **modo demo** (los datos quedan solo en ese navegador):

```bash
cd public
python3 -m http.server 8000
# abrir http://localhost:8000
```

## Publicarla para que todos la abran desde el celular (gratis)

La base de datos y el hosting usan **Firebase** (plan gratuito *Spark*, alcanza de sobra).

### 1. Crear el proyecto y la base de datos
1. Entrá a <https://console.firebase.google.com> y creá un proyecto (podés desactivar Analytics).
2. En el menú: **Compilación → Firestore Database → Crear base de datos** (modo producción, la región que quieras).
3. En **Configuración del proyecto (⚙️) → Tus apps**, agregá una app **Web** (`</>`). Copiá el objeto `firebaseConfig`.
4. Pegalo en `public/firebase-config.js`, por ejemplo:
   ```js
   export const firebaseConfig = {
     apiKey: "AIza...",
     authDomain: "mi-amigo-invisible.firebaseapp.com",
     projectId: "mi-amigo-invisible",
     storageBucket: "mi-amigo-invisible.appspot.com",
     messagingSenderId: "123456789",
     appId: "1:123456789:web:abc123"
   };
   ```
   (Estos datos no son secretos: Firebase está pensado para que vayan en la web. La protección la dan las reglas de `firestore.rules`.)

### 2. Subir la web y las reglas
Necesitás [Node.js](https://nodejs.org) instalado:

```bash
npm install -g firebase-tools
firebase login
firebase use --add            # elegí el proyecto que creaste
firebase deploy               # sube la web (Hosting) y las reglas de Firestore
```

Al terminar te da una URL del tipo `https://mi-amigo-invisible.web.app`. ¡Esa es la que compartís!

### Opción sin instalar nada: GitHub Pages
El repo incluye `.github/workflows/pages.yml`, que publica `public/` en GitHub Pages en cada push.
1. En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. En la consola de Firebase: **Firestore → Reglas**, pegá el contenido de `firestore.rules` y tocá **Publicar**.
3. La app queda en `https://<usuario>.github.io/<repo>/`.

### Alternativas de hosting
Como son archivos estáticos, la carpeta `public/` también se puede publicar en **GitHub Pages**, **Netlify** o **Vercel**. En ese caso igual tenés que subir las reglas a Firestore (`firebase deploy --only firestore:rules`, o pegarlas a mano en la consola: Firestore → Reglas).

## Privacidad
- La app no muestra en pantalla a quién le tocó a cada uno (ni siquiera al organizador).
- Las reglas de Firestore impiden modificar o borrar un sorteo ya hecho: solo se puede **agregar** una asignación nueva.
- Es un juego entre conocidos, no un sistema de alta seguridad: alguien con conocimientos técnicos que abra las herramientas de desarrollador del navegador podría leer los datos del sorteo.
