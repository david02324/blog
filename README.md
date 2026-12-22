# blog

[blog.jangdaw.it](https://blog.jangdaw.it)의 소스입니다. 글은 이 레포의 **이슈**로 쓰고, 정적 페이지로 빌드해 GitHub Pages에 올립니다.

## 글 쓰기

1. 이 레포에 이슈를 엽니다. 이슈 제목이 글 제목, 본문이 글 내용입니다.
2. `post` 라벨을 붙이면 공개됩니다. 1~2분 뒤 사이트에 반영됩니다.
3. `post` 외의 라벨은 그대로 글의 **태그**가 됩니다.

- **이미지**: 이슈 편집기에 끌어다 놓으면 됩니다. 빌드할 때 `content/images/`로 내려받아 레포에 저장하므로 GitHub 첨부 주소에 의존하지 않습니다.
- **수정**: 이슈를 고치면 글도 바뀝니다.
- **내리기**: 이슈를 닫거나 `post` 라벨을 떼면 글이 내려갑니다.
- **초안**: `post` 라벨을 붙이지 않은 이슈는 공개되지 않습니다. 단, 레포가 공개라 이슈 자체는 누구나 볼 수 있습니다.
- 레포 주인이 쓴 이슈만 글이 됩니다.

### 주소와 날짜 정하기

이슈 본문 맨 위에 주석을 넣으면 됩니다. GitHub 화면에는 보이지 않습니다.

```
<!--
slug: go-scheduler-internals
date: 2024-06-01
description: 검색 결과와 공유 미리보기에 나올 한 줄 요약
-->
```

| 항목 | 생략하면 |
|------|----------|
| `slug` | 이슈 번호 (`/posts/12/`) |
| `date` | 이슈를 연 날짜 |
| `description` | 본문 앞 140자 |

### 이미지 캡션

이미지 바로 뒤에 기울임 글씨를 붙이면 캡션이 됩니다.

```
![](이미지 주소)_캡션_
```

## 구조

| 경로 | 설명 |
|------|------|
| `scripts/sync.mjs` | 이슈를 `content/`로 가져옵니다 (글 + 이미지). |
| `scripts/build.mjs` | `content/`로 `dist/`에 사이트를 만듭니다. 네트워크가 필요 없습니다. |
| `content/posts/` | 글 파일. 워크플로가 이슈에서 가져와 커밋합니다. |
| `content/images/` | 글에 쓰인 이미지. |
| `src/style.css` | 스타일. |
| `static/` | 그대로 복사되는 파일 (`CNAME`, `robots.txt`, 파비콘). |
| `.github/workflows/deploy.yml` | 이슈가 바뀌거나 푸시할 때 동기화, 빌드, 배포. |

`content/posts/`의 파일은 이슈가 원본입니다. 직접 고쳐도 다음 동기화에서 덮어써집니다. 이슈 없이 파일로만 글을 두려면 머리말에서 `issue` 항목을 빼면 됩니다.

## 로컬에서 보기

```bash
npm install
GITHUB_TOKEN=$(gh auth token) npm run sync   # 이슈에서 글 가져오기 (선택)
npm run build
python3 -m http.server 4174 --directory dist
```
