# memo.

누구나 제목과 텍스트를 올리고, 열어보고, 삭제할 수 있는 작은 클라우드 게시판입니다. Vercel의 정적 프론트엔드 + Node.js API와 Neon Postgres를 사용합니다. 폰트 패키지, 마크다운, 파일 첨부, 개별 계정은 없습니다.

## 기능

- 제목(120자) + 본문(100,000자) 등록
- 최신순 / 조회수순 정렬, 30개씩 더 보기
- 메모를 열 때 조회수 1 증가. 목록 방문은 미집계이며 고유 방문자 수가 아닙니다.
- `http://`, `https://`, `www.` 주소 클릭 지원. HTML은 실행하지 않고 텍스트로 표시
- 누구나 삭제 가능, 삭제 전 확인
- `?memo=글ID`로 개별 메모 공유
- 하단에 사용 가능한 텍스트 용량 표시, 삭제 즉시 반환
- 선택적 공통 접속 비밀번호, 7일 HttpOnly 쿠키
- 모바일 화면 지원

## Vercel 배포

1. Vercel에서 **Add New → Project → exelenta/memo**를 가져옵니다. Framework는 **Other**, Root Directory는 저장소 루트입니다. 빌드 및 출력 경로는 `vercel.json`에서 설정됩니다.
2. 프로젝트의 **Storage / Marketplace → Neon**에서 **Free** DB를 만들고 프로젝트에 연결합니다. `DATABASE_URL` 환경변수가 추가되어야 합니다. 표시되는 플랜 조건은 생성 화면에서 확인하세요.
3. 선택적으로 **Settings → Environment Variables**에 `APP_PASSWORD`를 추가합니다. 설정하지 않거나 빈 값이면 공개 게시판입니다. 브라우저에 전달되는 변수가 아니므로 `NEXT_PUBLIC_` 등의 접두사를 붙이지 마세요.
4. 배포할 환경(Production, 필요하면 Preview)에 변수를 적용하고 **Redeploy**합니다. 첫 API 요청에서 테이블과 인덱스를 자동으로 생성합니다. DB 사용자는 CREATE TABLE/INDEX 권한이 필요합니다.
5. 배포 주소에서 작성 → 상세 열기 → 정렬 → 삭제를 확인합니다. Preview와 Production을 같은 DB에 연결하면 글도 공유됩니다. 원치 않으면 Preview DB를 분리하세요.

별도 서버를 구매할 필요는 없지만 **영구 저장용 DB 연결은 필요**합니다. Vercel 함수 내부 파일이나 브라우저 localStorage에 글을 저장하지 않습니다. DB가 연결되지 않으면 연결 안내를 표시하며 가짜 저장이나 메모리 저장으로 대체하지 않습니다.

## 환경변수

| 이름 | 필수 | 설명 |
| --- | --- | --- |
| `DATABASE_URL` | 예 | Neon Postgres 연결 문자열. Vercel Marketplace 연결 권장 |
| `APP_PASSWORD` | 아니요 | 모든 방문자가 공유하는 접속 비밀번호. 비워두면 공개 |
| `MEMO_STORAGE_LIMIT_MB` | 아니요 | 제목+본문 UTF-8 바이트 총합에 대한 앱 한도(MiB). 기본 50 |

하단의 **메모 저장공간**은 앱에서 정한 텍스트 한도입니다. DB의 인덱스, 메타데이터, 삭제 공간 회수, 백업, 다른 테이블을 포함하는 실제 DB 용량이나 공급자 요금제 잔여 용량을 의미하지 않습니다. 실제 용량·연산·트래픽은 Neon/Vercel 대시보드에서 확인하세요. 앱 한도를 DB 한도보다 작게 유지하는 것을 권장합니다. 등록/삭제 SQL은 용량 집계를 원자적으로 갱신하며 동시 요청도 한도를 넘길 수 없습니다. 앱 외부에서 DB를 직접 수정하면 집계도 별도로 조정해야 합니다.

무료 DB로 시작할 수 있습니다. 2026-10-02 Neon 공식 공지 기준 Free 플랜은 프로젝트당 1GB를 제공합니다. 연산·트래픽 등의 사용 한도가 있으며 Vercel Marketplace 가입 화면의 플랜 조건을 우선 확인하세요.

- [Vercel 저장소 연결 안내](https://vercel.com/docs/marketplace-storage)
- [Neon Free 저장공간 안내](https://neon.com/blog/neon-free-plan-1-gb-per-project)
- [Neon 현재 요금제](https://neon.com/pricing)

## 접속 비밀번호

`APP_PASSWORD`를 설정하면 목록/내용/용량과 모든 변경 API에 비밀번호가 적용됩니다. 로그인 화면과 정적 UI는 공개지만 글은 서버 인증 후에만 제공됩니다. 비밀번호를 바꾸고 재배포하면 기존 쿠키도 무효화됩니다. 로그인한 사람은 모두 동일하게 작성·삭제할 수 있습니다.

요청하신 대로 CAPTCHA나 별도 봇 차단은 없습니다. 비밀번호는 접근을 제한하지만 봇 방어 자체는 아닙니다. 글 크기·총 저장 한도, 안전한 텍스트 출력, 변경 요청의 Origin 검사만 기본 적용했습니다. 비밀번호가 없으면 누구든 전체 게시글을 삭제할 수 있습니다.

## 로컬 실행 및 검증

Node.js 22 이상:

```sh
npm ci
```

`.env.example`을 `.env.local`로 복사해 실제 DB 연결 문자열을 입력합니다. 그다음:

```sh
npm run dev
```

`http://127.0.0.1:3000`을 엽니다. 로컬에서도 클라우드 DB에 실제로 기록되므로 테스트용 DB를 권장합니다.

```sh
npm run check
npm test
```

테스트는 Neon HTTP 전송을 로컬 PGlite PostgreSQL 엔진으로 교체하여 API의 실제 SQL을 실행합니다. 작성/조회/삭제, UTF-8 용량 반환, 동시 업로드 한도, 페이지 처리, 인증, 입력 검사, 링크 처리를 검증합니다. 외부 Neon/Vercel 연결에 대한 배포 테스트는 DB 연결 후 별도로 필요합니다.
