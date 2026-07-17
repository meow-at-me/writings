# ~/writings

터미널 감성의 VS Code 스타일 블로그. 빌드 도구·서버 없이 `index.html`만 열면 됩니다.

```
writings/
├─ index.html          # 골격 (건드릴 일 거의 없음)
├─ assets/
│  ├─ posts.js         # ← 글은 여기에 씁니다
│  ├─ app.js           # 에디터/터미널 엔진
│  └─ styles.css       # 테마 4종 (dark / green / violet / amber)
└─ README.md
```

## 보기

`index.html` 더블클릭. (또는 로컬 서버: `python -m http.server` 후 브라우저에서 접속)

## 글 쓰기 — ① 에디터에서 바로 (권장, Chrome / Edge)

에디터 창에서 직접 타이핑 → 자동 저장. File System Access API 사용.

1. **File > Open Folder…** (`Ctrl+O`) → 글을 둘 폴더 선택 후 권한 허용.
   - 권한은 브라우저(IndexedDB)에 저장돼, 다음 방문 때 상태바 폴더명(`▸ …`)을 누르면 재연결.
2. **File > New File…** (`Ctrl+N`, 또는 탐색기 `+ new`) → 에디터가 편집 모드로 열립니다.
3. 그냥 씁니다. **자동 저장**되고, `Ctrl+S` 로 즉시 저장, `Ctrl+E` 로 편집↔미리보기 토글.

**파일 이름 = 제목**: 본문 **첫 줄(`# 제목`)이 곧 파일 이름**이 됩니다.
`# 오늘의 기록` → `posts/오늘의 기록.md`. 제목을 바꾸면 파일도 자동으로 이름이 바뀝니다.

- 저장 위치는 기본 `posts/`. 폴더는 최초 1회만 고르면 그 뒤론 알아서 저장돼요.
- 기존 글 수정: **✎ Edit** 버튼 → 고치고 자동 저장.
- 글 삭제: **File > Delete Post…** (디스크에서 제거, 확인 후).
- 폴더 안의 모든 `.md`(하위 폴더 포함)는 다음에 열 때 자동 로딩. `date` 프런트매터를 읽고/씁니다.
- 폴더를 연결하지 않으면 `.md` 가 **다운로드**됩니다.

터미널에서도: `mount`(폴더 연결), `new`, `edit`, `save`, `rm <경로>`.

## 공개하기 — GitHub Pages (방문자는 읽기 전용)

이 페이지는 **여는 방식에 따라 모드가 갈립니다**:

| 여는 방식 | 모드 |
|-----------|------|
| `index.html` 더블클릭 (`file://`) | **작가 모드** — 편집·저장·삭제 전부 가능 |
| GitHub Pages 등 웹 (`https://`) | **독자 모드** — 읽기만 가능, 편집 UI 자동 숨김 |

순서:

1. **Open Folder 는 반드시 `writings` 루트로** 연결하세요.
   저장할 때마다 루트에 `posts-index.json`(공개용 글 목록)이 자동 갱신됩니다.
2. GitHub에 push:
   ```bash
   git add .
   git commit -m "post"
   git push
   ```
3. GitHub 저장소 **Settings → Pages → Branch: main, / (root)** 로 켜기.
4. 방문자는 `posts-index.json` 에 실린 `.md` 만 읽을 수 있고,
   New File · Open Folder · Edit · Delete 등 글쓰기 기능은 보이지 않습니다.
   (welcome.md 같은 글쓰기 안내글도 공개 화면에선 숨겨져요.)

로컬에서 공개 화면을 미리 보려면: `python -m http.server` 후
`http://localhost:8000` 접속 — http로 열리므로 독자 모드로 보입니다.

### 방문자에게 뭐가 보이나 (숨김 규칙)

방문자 화면에 뜨는 건 **딱 두 가지**뿐입니다:

1. `posts-index.json` 에 실린 글 (= Open Folder 로 저장한 진짜 글)
2. `about/me.md` 자기소개 (샘플 글 welcome/colophon/til 은 자동 숨김)

숨기고 싶은 글은:

- **`drafts/` 폴더에 두세요** — 로컬에선 보이고 편집도 되지만,
  공개 목록에서 자동 제외 + `.gitignore` 로 push 자체가 안 됩니다.
  `_` 로 시작하는 폴더도 동일하게 취급돼요.
- push 안 한 파일은 당연히 사이트에 존재하지 않습니다.

> 주의: 저장소가 public이면 GitHub 저장소 자체에서는 push된 모든 파일을
> 볼 수 있어요. "블로그에 안 보임" ≠ "비밀"입니다. 진짜 비공개 글은
> `drafts/` 에 두거나 push 하지 마세요.

## 글 쓰기 — ② 코드로 직접 (오프라인/번들 샘플)

`assets/posts.js` 의 `POSTS` 배열에 객체 하나만 추가하면 끝입니다.

```js
{
  path:  "posts/my-post.md",   // 탐색기에 보일 경로 (폴더/파일명)
  title: "my-post.md",          // (선택) 탭 제목
  date:  "2026-06-20",          // (선택) Git 패널 정렬용
  body:  `# 제목

본문을 **마크다운**으로 씁니다.`,
}
```

지원 문법: `# 제목`, `**굵게**`, `*기울임*`, `` `코드` ``, `[링크](url)`,
`- 목록`, `> 인용`, ` ``` 코드블록 ``` `, `---` 구분선, `![이미지](url)`.

`path` 의 폴더명(`posts/`, `about/` 등)이 탐색기 폴더가 됩니다.
프로필/링크는 같은 파일 상단의 `PROFILE` 객체에서 수정하세요.

## 단축키 & 터미널

| 키 | 동작 |
|----|------|
| `Ctrl`+`N` | New File (새 글) |
| `Ctrl`+`O` | Open Folder (폴더 연결) |
| `Ctrl`+`E` | 편집 ↔ 미리보기 전환 |
| `Ctrl`+`S` | 저장 |
| `Ctrl`+`F` | 파일 내 검색 |
| `Ctrl`+`` ` `` | 터미널 토글 |
| `Ctrl`+`B` | 사이드바 토글 |
| `↑` / `↓` | 터미널 명령 히스토리 |
| `Tab` | 터미널 자동완성 |

터미널 명령: `ls`, `cat <file>`, `tree`, `search <q>`,
`theme <dark|green|violet|amber>`, `mount`, `new`, `edit`, `save`, `rm <path>`,
`whoami`, `neofetch`, `date`, `clear`.

테마는 상태바 오른쪽 이름을 클릭하거나, 좌하단 설정(⚙) 패널에서도 바꿀 수 있고
`localStorage` 에 저장됩니다.
