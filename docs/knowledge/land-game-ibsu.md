# IBSU — The Ink Gallery (repo Land-Game-IBSu): handover
(შეჯამება აწყობილია მხოლოდ repo-ს კოდიდან, README-დან და git ისტორიიდან, 2026-12-18. ეს IBSU-ს stickman თამაშ-landing-ია; syniotec-ის showroom სხვა repo-შია, `Land-Game-IBSu-`, იხ. `land-game-ibsu-devices-showroom.md`.)

## 0. პროექტის ბარათი
- **Repo:** `easyvibesuxui-sketch/Land-Game-IBSu`, ბრენჩი `claude/stickman-game-landing-5crars` (HEAD `97fd3f7`, 2026-08-06). ეს repo-ს ერთადერთი და default ბრენჩია. სულ 8 commit, ყველა Claude-ის, ერთ დღეს (2026-08-06).
- **PR:** არ არის (`git ls-remote`-ში `refs/pull/*` არ ჩანს).
- **Live:** https://ibsu-ink-gallery.netlify.app (README და `97fd3f7`; `curl -sI` აბრუნებს 200-ს, `server: Netlify`). README-ს მიხედვით live-ზე დევს ერთფაილიანი `dist/index.html`, ხელით ატვირთული და არა repo-დან აწყობილი. ვინ ატვირთა და მას მერე Git მიუერთდა თუ არა, უცნობია. GitHub Pages არ არის (404).
- **Stack:** სტატიკური HTML + CSS + ES module JS, build-ის გარეშე. Three.js 0.169.0 (`importmap`, jsDelivr CDN), GSAP 3.12.5, Web Audio API. ფონტები Caveat და Kalam (Google Fonts). სურათი და აუდიო ფაილი არ არის: ყველა ტექსტურა canvas-ზე იხატება, ყველა ხმა სინთეზირდება.
- **გაშვება:** `python3 -m http.server 8000` → http://localhost:8000 (ფაილიდან პირდაპირ არ იხსნება, ES module-ის გამო). `dist/index.html` სერვერის გარეშეც მუშაობს. ავტომატური ტესტები არ არის.
- **დიზაინის ასლები (მხოლოდ მინიშნება):** `/opt/projects/knowledge/artifacts/ibsu/` (მაგ. `ibsu-the-hall`). რომელი ეკუთვნის ამ repo-ს, უცნობია.

## 1. მიზანი
README-ს მიხედვით: ინტერაქტიული მინი-თამაში, landing IBSU-ს აბიტურიენტებისთვის. მელნით დახატული stickman გალერეის დარბაზში დადის და ექვს კარს აღებს. თითო კარი ქაღალდის popup-ს აჩენს და ibsu.edu.ge-ის აბიტურიენტის გვერდის შესაბამის ნაწილს ახალ ჩანართში ხსნის. ვინ შეუკვეთა და სად უნდა გამოქვეყნდეს (უნივერსიტეტის საიტზე თუ ცალკე), უცნობია.

## 2. რა გაკეთდა
- **ფაილები:** `index.html` (markup, CDN, UI overlay-ები), `styles.css` (ლოგო, HUD, modal-ები, touch კონტროლი), `game.js` (~2 300 ხაზი: სამყარო, პერსონაჟი, ფიზიკა, აუდიო), `dist/index.html` (ერთფაილიანი build, ~870 KB), `netlify.toml`, `README.md`.
- **6 კარი:** Programs, Tuition, Fees, Calculation, Trainings For Pupils, Open Day. ყველა მონაცემი `game.js`-ის `DOOR_DEFS` მასივშია.
- **დარბაზი:** 18 ნახატი კედლებზე, თოკის ბოძები, კარზე და კარის ზემოთ დაფაზე დაწერილი სახელები.
- **Stickman:** rig-ი სიარულის, ხტომის და კარის გაღების ანიმაციებით, ნახშირით „დაჯღაბნილი“ თავი, რბილი ჩრდილი.
- **მართვა:** კლავიატურა (WASD/ისრები, Space, E/Enter, Esc), იატაკზე ან კარზე დაწკაპება, მობილურზე ვირტუალური joystick და ღილაკები JUMP/OPEN.
- **„How to move“ ბარათი:** პირველ ვიზიტზე ჩნდება, კლავიატურის ნახატით და ექვსი კარის ჩიპებით (დაწკაპებაზე stickman კართან მიდის). `?` ღილაკი თავიდან ხსნის.
- **ისტორია მოკლედ:**
  - `07d04b4` პირველი ვერსია; კარის URL-ები placeholder-ები იყო.
  - `37d359c` სახელები კარზეც დაიწერა; ფიზიკა 60 Hz-იან ფიქსირებულ ნაბიჯზე გადავიდა.
  - `f51c380` მოძრაობის გიდი; გიდი modal გახდა.
  - `7bc2f98` Netlify-ის კონფიგი.
  - `dd1e02a` კარებზე IBSU-ს ნამდვილი გვერდები (ძიების ინდექსიდან ნაპოვნი).
  - `af44ab0` Calculation-ისა და Open Day-ს ბმულები, „site owner“-ის მოწოდებული.
  - `d369272` ერთფაილიანი `dist/index.html`.
  - `97fd3f7` README-ში live URL და deploy-ის აღწერა.

## 3. გადაწყვეტილებები
- **მელნის სტილი:** ყველა ზედაპირი unlit (`MeshBasicMaterial`), ჩრდილი არ არის. სიღრმე ნაცრისფერი საფეხურებით და შავი გეომეტრიით მიიღწევა. ხაზები წამში ~8-ჯერ „ცახცახებს“, როგორც ხელით გადახატულ ანიმაციაში.
- **ფაილების გარეშე:** ტექსტურები canvas-ზე იხატება, ხმები Web Audio-თი იქმნება. ამიტომ preloader ფონტებს ელოდება; 4 წამის მერე ჩვეულებრივ cursive ფონტზე გადადის.
- **მოძრაობა სამყაროს მიმართ, არა კამერის:** კამერის მიმართ მართვისას პერსონაჟი სპირალზე დადიოდა. კამერის yaw ±45°-ით არის შეზღუდული.
- **ფიზიკა 60 Hz sub-step-ით:** სუსტ მოწყობილობაზე თამაში აღარ ნელდება (~8 fps-მდე).
- **ახალი ჩანართი 850 ms-ში იხსნება:** popup ჯერ ჩანს, ბრაუზერი კი `window.open`-ს მაინც უშვებს. თუ დაბლოკა, რჩება ღილაკი „Go to the page“.
- **ხტომის ხმა სრულ ხმაზე** (`gain = 1.0`), README-ს მიხედვით „per the brief“. თავად brief repo-ში არ არის, უცნობია.
- **კარის URL-ები:** ibsu.edu.ge build-ის გარემოდან მიუწვდომელი იყო, ამიტომ Programs, Tuition და Trainings ძიების ინდექსით დადგინდა. Fees და Tuition ერთ გვერდზეა. Calculation და Open Day მოაწოდა „site owner“-მა. Calculation-ის ბმულს `/en/` არ აქვს. Open Day Google Form-ია; ბმული გაიწმინდა (`/u/0/`, `authuser`, `fbclid` და სხვა ამოიღეს).
- **Netlify:** Claude-ის გარემოდან api.netlify.com დაბლოკილი იყო, ამიტომ live-ზე ერთფაილიანი ვერსია ხელით აიტვირთა.
- ტექსტი ინგლისურადაა (`lang="en"`). ქართული ვერსია არ არის.

## 4. ტექნიკური დეტალები
- **`DOOR_DEFS`** (`game.js`-ის თავში): `name`, `side` (`'L'`/`'R'`), `z` (0 → -42 დარბაზის სიგრძეზე), `url`, `blurb`. მისგან იქმნება ოთახი, კედლები, დაფები, collision, დასაწკაპი ზონები და გიდის მენიუ. კარის გადარქმევა ან გადატანა მხოლოდ აქ ხდება.
- **Public API** `window.IBSUGallery`: `goToDoor(name|index)`, `placeAt(x, z)`, `doors`, `state`, `jump()`, `interact()`, `setMuted(bool)`.
- **Collision:** ოთახის კედლები, თოკის ბოძები, ოთახში შემოღებული კარი capsule-ად.
- **აუდიო:** ხტომა = triangle sweep + ხმაური; კარის ჭრიალი = sawtooth, LFO და bandpass, ბოლოს ჩხაკუნი. `AudioContext` პირველ დაწკაპებაზე იქმნება.
- **გიდი:** `localStorage` გასაღები `ibsu-gallery-guide-seen`. გიდის დროს input იბლოკება და render loop ჩერდება (blur-ის ქვეშ ცოცხალი WebGL frame rate-ის ~2/3-ს ჭამდა).
- **მუდმივები:** `FIXED_DT = 1/60`, `MAX_SUBSTEPS = 8`, `CAM_YAW_LIMIT = 0.78`. DPR ≤ 2 (touch-ზე 1.6). 320px-მდე responsive; ვიწრო ეკრანზე vertical FOV იზრდება. ჩანართის დამალვისას თამაში პაუზდება.
- **Tokens:** `--paper #fdfdfb`, `--paper-warm #f7f5ef`, `--ink #14140f`, `--ink-soft #4a4a44`, `--ink-faint #9b9b93`, `--font-hand Caveat`, `--font-body Kalam`.
- **`dist/index.html`:** Three.js და GSAP esbuild-ით შეკრული, ფონტები base64-ად, გარე მოთხოვნა არ არის (მკაცრი CSP-სთვის). esbuild-ის ბრძანება README-შია; ფაილში ჩასმის სკრიპტი repo-ში არ არის.
- `netlify.toml`: publish `.`, build არ არის, `*.js`-ზე `Content-Type: text/javascript`. Backend არ არის.

## 5. რა დარჩა
- Netlify-ს Git-თან მიერთება, რომ deploy ავტომატური გახდეს და live-ზე multi-file ვერსია ჩაჯდეს (README). გაკეთდა თუ არა, უცნობია.
- `dist/index.html` ხელით გენერირდება; `game.js`-ის ყოველი ცვლილების მერე თავიდან უნდა აეწყოს, თორემ live ძველი დარჩება.
- კარის ბმულები და ტექსტები (მაგ. „Open Day ყოველ პარასკევს 15:00-ზე“) ძიების ინდექსიდან აეწყო; ცოცხალ ibsu.edu.ge-თან შესამოწმებელია. Calculation-ის ინგლისური ვერსია არსებობს თუ არა, შესამოწმებელია.
- multi-file ვერსია CDN-ებზე და Google Fonts-ზეა დამოკიდებული.
- ქართული ენის ვერსია არ არის. საჭიროა თუ არა, უცნობია.
- ფუტერის credit (khomeriki.design), რომელიც სხვა repo-ებს აქვს, აქ არ არის.
- ავტომატური ტესტები არ არის; რეალურ მოწყობილობებზე შემოწმება commit-ებში არ ჩანს (გაზომვები software rasteriser-ზეა).

## 6. ტერმინები
Stickman — ხაზებით დახატული კაცუნა. Ink / boil — მელნის სტილი; „boil“ ხაზების მცირე ცახცახია, ხელით გადახატული ანიმაციის ეფექტი. Unlit material — მასალა განათების გარეშე. Sub-step — ფიზიკის ფიქსირებული ნაბიჯი კადრის შიგნით. FOV — ხედვის კუთხე. DPR — ეკრანის პიქსელის სიმკვრივე. Importmap — ბრაუზერში მოდულის სახელის URL-ზე მიბმა. Transient activation — მომხმარებლის მოქმედების შემდეგ მოკლე დრო, როცა ბრაუზერი popup-ს უშვებს. CSP — ბრაუზერის უსაფრთხოების წესი, რომელიც გარე სკრიპტებს ზღუდავს. Open Day — ღია კარის დღე. Entrant — აბიტურიენტი.
