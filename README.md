# Physics Classroom

Website for a physics teacher: Class 11/12 formula sheets, previous year questions,
chapter folders of questions, a photo-to-question tool and a chat portal.
Plain HTML, CSS and JavaScript. No build step and no server.

## Put it online with GitHub Pages
1. Create a repository on github.com (public on a free account).
2. **Add file → Upload files**, then drag in everything inside this folder (not the folder itself). Commit.
3. **Settings → Pages → Build and deployment**: Source "Deploy from a branch", branch `main`, folder `/ (root)`. Save.
4. After a minute or two the site is at `https://USERNAME.github.io/REPOSITORY/`.

## Run on your computer
`python3 -m http.server 8000`, then open http://localhost:8000.
Double-clicking index.html will not work.

## First-time setup (teacher)
1. Press **Teacher mode**, open **Settings**, add your name and photo.
2. Create a key at https://aistudio.google.com and paste it in Settings.
3. Check the starter formula sheets and delete the sample question.

## Publishing changes
Edits are saved in the teacher's browser only. **Settings → Download content.json**, then upload it
to the repository (replacing the old file). Students see it after GitHub Pages updates.
Keep the downloaded file as your backup too.

## Limits of this version
- "Teacher mode" is not a password. Anyone can switch it on, but their edits stay in their own browser;
  only someone with access to your GitHub repository can change what others see.
- Everything in content.json is public, including answer keys and any photos you show or hide on screen.
  Do not rely on it for graded tests.
- Never write your API key into any file in the repository.
- Many photos make content.json large. GitHub's web upload accepts files up to 25 MB.
  Beyond that, move to a database (replace `js/store.js`).

## Changing things
- AI provider: `js/ai.js`
- Saving and loading: `js/store.js`
- Screens: `js/app.js`
- Look: `styles.css`

Maths is drawn with KaTeX (MIT licence, see `vendor/katex/LICENSE`).
