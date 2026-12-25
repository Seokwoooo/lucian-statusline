<div align="center">

<img src="assets/logo.svg" width="56" alt="lucianLabs">

# Lucian Statusline

**Claude Code 상태 줄 44가지. 5시간·주간 한도가 얼마나 남았고, 리셋까지 버틸 수 있는지 보여 줍니다.**

[English](README.md) · 한국어 · [라이브 갤러리](https://lucianlabs.dev/statusline/)

<img src="assets/demo-ko.gif" width="900" alt="Claude Code 입력창 아래에 디자인 12가지가 차례로 바뀌는 모습">

</div>

## 설치

[갤러리](https://lucianlabs.dev/statusline/)나 [아래 목록](#디자인)에서 번호를 고른 뒤 실행하세요.

```bash
npx lucian-statusline 2
```

몇 초 안에 Claude Code에 나타납니다. 다른 번호로 다시 실행하면 바뀝니다.

```bash
npx lucian-statusline preview       # 44가지를 내 터미널에 그려 보기
npx lucian-statusline preview 23 --state out
npx lucian-statusline uninstall     # 원래 쓰던 statusline으로 되돌리기
```

한국어와 영어로 나옵니다. 시스템 언어를 따르고, `--lang ko`나 `--lang en`으로 정할 수도 있습니다.

처음에 알려 드린 `npx github:Seokwoooo/lucian-statusline 2`도 npm 11 이하에서는 그대로 됩니다. npm 12부터는 GitHub에서 바로 설치하는 것을 기본으로 막으므로 위 명령을 쓰세요.

**필요한 것:** Node.js 18 이상, git, 24비트 색을 지원하는 터미널. 한도 값은 Claude Code가 Claude 구독 계정에 알려 주는 값을 씁니다. 값이 없으면 그 자리에 `--`가 나옵니다.

## 보여 주는 것

- **5시간·주간 한도:** 얼마나 썼고 언제 리셋되는지.
- **예보:** 최근 30분 사용량으로 계산한 리셋 시점의 예상치. `리셋 때 41% 여유`면 넉넉합니다. 모자랄 것 같으면 언제 바닥나고 얼마나 막히는지 알려 줍니다.
- **컨텍스트:** 얼마나 찼고 지금까지 몇 번 compact 됐는지.
- **세션:** 모델, effort, 폴더, git 브랜치, 커밋 안 한 변경, 경과 시간.

예보에는 10분 치 기록이 필요해서, 처음 설치하면 `예보 측정 중 · 10분 뒤`라고 나옵니다.

## 디자인

<details open><summary><b>틀</b> · 2, 8~12</summary><br><img src="assets/frames-ko.png" alt="틀 디자인"></details>
<details><summary><b>타임라인</b> · 1, 6, 7, 13, 14</summary><br><img src="assets/timeline-ko.png" alt="타임라인 디자인"></details>
<details><summary><b>줄</b> · 3~5, 15~21</summary><br><img src="assets/rows-ko.png" alt="줄 디자인"></details>
<details><summary><b>상자</b> · 22~28</summary><br><img src="assets/boxes-ko.png" alt="상자 디자인"></details>
<details><summary><b>기호·색</b> · 29~34</summary><br><img src="assets/marks-ko.png" alt="기호·색 디자인"></details>
<details><summary><b>심플</b> · 35~44</summary><br><img src="assets/simple-ko.png" alt="심플 디자인"></details>

그림은 폭이 80칸 남짓일 때의 모습입니다. 터미널이 넓으면 더 자세히, 좁으면 줄여서 그립니다.

## 작동 방식

설치하면 파일 몇 개를 `~/.claude/lucian-statusline/`에 복사하고 `~/.claude/settings.json`의 `statusLine`을 바꿉니다. 다른 설정은 건드리지 않고, 쓰던 statusline은 `uninstall` 때 되돌리도록 저장해 둡니다. `CLAUDE_CONFIG_DIR`도 따릅니다.

Claude Code가 1초마다 스크립트를 실행하면서 세션 정보를 JSON으로 넘겨줍니다. 스크립트는 그 값과 `git status`, 세션 기록에 남은 compact 기록만 읽습니다. 네트워크 요청이 없고, 토큰을 쓰지 않으며, 의존성도 없습니다. 기억해 두는 값(사용량 기록, git 상태, compact 횟수)은 내 컴퓨터의 `~/.claude/lucian-statusline/state/`에만 남습니다.

| 파일 | |
|---|---|
| [`lib/engine.js`](lib/engine.js), [`lib/engine.en.js`](lib/engine.en.js) | 디자인 44가지 (한국어, 영어) |
| [`lib/statusline.js`](lib/statusline.js) | 세션 정보를 숫자로, 디자인을 터미널 글자로 바꿈 |
| [`bin/cli.js`](bin/cli.js) | 설치, 미리 보기, 되돌리기 |

디자인 하나는 `[글자, 글자색, 바탕색, 굵게]` 조각으로 된 줄을 돌려주는 함수입니다. 직접 만들려면 엔진에서 하나를 복사해 새 `id`를 주고 [`lib/designs.json`](lib/designs.json)에 추가하세요. `npm test`가 모든 디자인을 상황별로, 다섯 가지 폭에서 검사합니다.

## 라이선스

[MIT](LICENSE). [lucianLabs](https://lucianlabs.dev/)에서 만들었습니다. Anthropic과 관련이 없습니다.
