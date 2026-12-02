"use client";

/** Last-resort boundary (root layout failed): no providers available, so keep it bilingual and dependency-free. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          display: "grid",
          placeItems: "center",
          minHeight: "100vh",
          background: "#F1F5F9",
          color: "#0F172A",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <h1>حدث خطأ غير متوقع · Something went wrong</h1>
          <button
            onClick={reset}
            style={{
              marginTop: 16,
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid #CBD5E1",
              background: "#fff",
              cursor: "pointer",
            }}
          >
            إعادة المحاولة · Try again
          </button>
        </div>
      </body>
    </html>
  );
}
