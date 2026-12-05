# 아이마음

3인 육아 전문가 상담 기록 — 아이의 행동과 내 마음의 온도를 남기면, 세 전문가의 시선과 오늘 바로 쓸 말을 카드로 받아 보는 PWA.

- 라이브: https://wjoehasa-eng.github.io/parenting-log/
- 저장: 이 기기 브라우저(localStorage) + 내 구글 계정의 비공개 시트(Apps Script 웹 앱)
- 공개 저장소에는 시트 주소·기록·개인정보가 들어 있지 않습니다.

## 구성

```
index.html               화면 뼈대
styles.css               토스 스타일 디자인
js/app.js                화면과 동작
js/store.js              기기 저장·병합·백업
js/sheet.js              비공개 시트 연동(JSONP 읽기 / POST 쓰기)
apps-script/Code.gs      구글 시트에 붙여 넣는 백엔드
manifest.webmanifest     PWA 설정
sw.js                    오프라인 껍데기 캐시
icon-192.png, icon-512.png
```

## 시트 준비 (사용자 1회 작업)

1. `[비공개] 아이마음` 시트 → **확장 프로그램 → Apps Script**
2. 왼쪽 위 **‘제목 없는 프로젝트’** 를 눌러 이름을 **`parenting-log`** 로 **먼저** 바꿉니다.
3. `apps-script/Code.gs` 전체를 붙여 넣고 저장합니다.
4. 편집기에서 `setup` 함수를 한 번 실행합니다. (`기록`·`분석요약`·`아이프로필` 탭과 머리글 확인)
5. **배포 → 새 배포 → 유형 ‘웹 앱’** · 다음 사용자로 실행 **나** · 액세스 권한 **모든 사용자**
6. 나온 `…/exec` 주소를 앱 **설정 → 비공개 시트 연결** 에 붙여 넣고 **연결하고 불러오기**.
7. **설정 → 이 페이지 링크 복사** 로 만든 `#s=` 링크를 다른 기기에서 열면 자동으로 연결됩니다.

## 탭 구성

| 탭 | 열 |
|---|---|
| `기록` | id, createdAt, updatedAt, date, child, category, stressScore, stressLabel, title, situation, childReaction, parentResponse, scriptQuote, summary, aiInsight, patterns, source, deleted |
| `분석요약` | id, updatedAt, periodLabel, overallSummary, topPatterns, encouragement, counselor, meetingJson |
| `아이프로필` | id, label, name, age, note, updatedAt |

## 상담가 구분 (`source`)

| 값 | 표시 | 방식 |
|---|---|---|
| `mobong` | 조선미 · 모봉 | 현실적·단호한 훈육, 독립성·책임감 코칭 |
| `heehi` | 최민준 · 희희파워 | 남아 심리, 행동 원인 해석, 실전 말투 처방 |
| `kkum` | 오은영 · 꿈동감동 | 기질·감정 수용, 부모 마음 다독임 |
| `app` | 직접기록 | 앱에서 직접 쓴 육아 일지 |

`분석요약.counselor` 는 `종합` 또는 위 값 중 하나이고, `meetingJson` 은
`{"headline":"…","members":[{"key":"mobong","point":"…"}],"strategy":["…"]}` 형태입니다.

## 원칙

1. **백업** — JSON 내보내기/불러오기, 시트 하루 1회 자동 백업(‘백업’ 탭은 자료가 생긴 뒤 자동 생성), 빈 값 덮어쓰기 방지.
2. **자동 불러오기** — 시트를 연결하면 즉시 `기록`·`분석요약`·`아이프로필` 을 읽어 합칩니다.
3. **원탭 연결** — `#s=` 링크와 ‘이 페이지 링크 복사’.
4. **개인정보 0건** — 코드·주석·커밋에 실제 자녀 이름·나이·시트 ID·`/exec` 주소를 넣지 않습니다. 아이 이름은 설정에서 입력한 값만 씁니다.
5. **아이콘** — 선명한 코발트 블루 바탕의 고대비 플랫 2D 심볼.
