# The Queue

A mobile-first 3D print scheduler built with Next.js App Router. It recommends which queued print to start based on printer availability, on-site hours, print duration, priority, and filament changes.

The app is installable as a PWA and stores scheduler data locally in the browser.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Production build

```bash
npm run build
npm start
```

## Push to GitHub

Create an empty GitHub repository named `the-queue`, then run:

```bash
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/the-queue.git
git push -u origin main
```

## Deploy with Vercel

1. Sign in to [Vercel](https://vercel.com/) with GitHub.
2. Select **Add New > Project**.
3. Import the `the-queue` repository.
4. Keep the detected Next.js defaults and select **Deploy**.

Vercel will build the project and publish the scheduler at the deployment root `/`. Future pushes to `main` will automatically create production deployments.

## PWA installation

After deployment, open the site in a supported mobile browser and choose **Add to Home Screen** or **Install app**. The service worker caches the app shell for offline access.
