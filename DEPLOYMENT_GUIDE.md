# VaultFlow Complete Deployment Guide

Because VaultFlow uses a Next.js frontend and a Python (Flask) backend, the easiest, most robust, and **free** way to host it is by splitting the deployment across two purpose-built cloud platforms:
1. **Vercel** (for the Next.js Frontend)
2. **Render** (for the Python Backend & PostgreSQL Database)

Here is the exact step-by-step process.

---

## Step 1: Push Your Code to GitHub
Both Vercel and Render deploy your code directly from GitHub. Every time you push an update to GitHub, they will automatically rebuild and deploy your site.

1. Go to [GitHub](https://github.com/) and create a new private repository called `vaultflow`.
2. Open your terminal in the root of your `vaultflow_UI` folder.
3. Run the following commands:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/vaultflow.git
   git push -u origin main
   ```

---

## Step 2: Deploy the Database (Render)
You can't use a local database for a live website. You need a cloud database.

1. Go to [Render.com](https://render.com/) and sign up.
2. Click **New +** > **PostgreSQL**.
3. Name it `vaultflow-db` and click **Create Database**.
4. Once created, copy the **Internal Database URL** (you will use this for the backend in the next step).

---

## Step 3: Deploy the Backend API (Render)
Now we deploy your Python Flask server.

1. In Render, click **New +** > **Web Service**.
2. Connect your GitHub account and select your `vaultflow` repository.
3. Configure the Web Service:
   - **Name**: `vaultflow-api`
   - **Environment**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `gunicorn -w 4 -b 0.0.0.0:$PORT app:app`
4. **Environment Variables**: Click "Advanced" and add the following:
   - `DATABASE_URL`: *(Paste the Internal Database URL from Step 2)*
   - `FLASK_SECRET_KEY`: *(Generate a long, random string. Do not use a simple word)*
   - `JWT_SECRET_KEY`: *(Generate another long, random string)*
5. Click **Create Web Service**. 
6. Render will build and launch your backend. Once it is live, copy the URL at the top left (e.g., `https://vaultflow-api.onrender.com`).

---

## Step 4: Deploy the Frontend (Vercel)
Vercel is the creator of Next.js, so deployment is completely automatic.

1. Go to [Vercel.com](https://vercel.com/) and sign up with your GitHub account.
2. Click **Add New** > **Project**.
3. Import your `vaultflow` GitHub repository.
4. **CRITICAL STEP**: Under "Framework Preset", ensure it says **Next.js**. Under "Root Directory", click Edit and type `frontend` (since your Next.js code is inside the `frontend` folder).
5. **Environment Variables**: Open the Environment Variables tab and add:
   - `NEXT_PUBLIC_API_URL`: *(Paste the URL of your Render backend API from Step 3, e.g., `https://vaultflow-api.onrender.com`)*
6. Click **Deploy**.
7. Vercel will build your frontend and issue a secure SSL (HTTPS) certificate automatically! Copy your new live domain (e.g., `https://vaultflow.vercel.app`).

---

## Step 5: The Final Polish (CORS)
Right now, your backend on Render will block requests from your frontend on Vercel for security reasons. You need to tell your backend to trust your new frontend domain.

1. Open `app.py` in your code editor.
2. Find where you initialize CORS (around line 20-30):
   ```python
   CORS(app)
   ```
3. Change it to restrict access specifically to your live frontend:
   ```python
   CORS(app, resources={r"/*": {"origins": ["http://localhost:3000", "https://vaultflow.vercel.app"]}}, supports_credentials=True)
   ```
4. Push this code change to GitHub:
   ```bash
   git add app.py
   git commit -m "Update CORS for production"
   git push
   ```
5. Render will automatically detect the push, rebuild your backend, and your application will be completely live, secure, and ready for global use!
