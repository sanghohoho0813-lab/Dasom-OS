/**
 * 사업체 상세는 화면 내용을 모두 브라우저에서 그린다(데이터는 DEMO 저장소·Supabase에서).
 * 서버가 그리는 부분은 사업체마다 같으므로, 주소마다 처음 열 때 한 번만 만들고 재사용한다.
 * (요청마다 서버에서 그리면 사업체를 누를 때마다 서버 왕복이 생겨 느려진다)
 */
export function generateStaticParams() {
  return [];
}

export default function BusinessDetailLayout({ children }: { children: React.ReactNode }) {
  return children;
}
