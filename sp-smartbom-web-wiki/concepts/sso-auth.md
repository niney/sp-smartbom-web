# SSO 인증

## 흐름

SmartBOM에는 자체 로그인 페이지가 없다. SamplePCB의 PHP 세션에 의존하여 인증한다:

```
사용자가 /smartbom/ 방문
  → 라우터 가드가 ensureAuth() 호출
    → sessionStorage에서 유효한 JWT 확인
    → 없거나 만료됨: GET /api/login (credentials: include)
      → PHP 백엔드가 세션 쿠키를 읽고 JWT 반환
      → 세션 없음: /bbs/login.php?url=<returnUrl>로 리다이렉트
    → JWT를 sessionStorage에 저장 (만료 30초 전 버퍼 적용)
    → JWT 페이로드 디코드 → 사용자 정보 추출 → 역할 파생
```

## 토큰 생명주기

- **저장소:** `sessionStorage` (탭별 격리)
- **키:** `smartbom_token`, `smartbom_token_expiry`
- **만료 버퍼:** 실제 만료 30초 전
- **갱신:** 401 응답 시 `authFetch`가 1회 재인증 시도 후 로그인으로 리다이렉트

## JWT 페이로드

JWT에 사용자 신원 필드가 포함된다 (다양한 명명 규칙 지원):
- `mb_id` / `mbId` / `sub` → 사용자 ID
- `mb_name` / `mbName` / `name` → 표시 이름
- `mb_email` / `mbEmail` / `email` → 이메일
- `member_type` / `memberType` → 회원 유형 (기업, 파트너, 일반)
- `mb_level` / `mbLevel` → 접근 레벨 (10 = 관리자)

## 관련 토픽

- [라우팅 & 인증](../topics/routing-auth.md) — 라우트 가드와 사용자 상태
- [서비스 & API](../topics/services-api.md) — authService와 fetchService 구현
- [역할 기반 접근](role-based-access.md) — JWT에서 역할이 파생되는 과정
