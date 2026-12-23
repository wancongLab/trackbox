import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/index.css";
import "./styles/inspector.css";

// Catch all unhandled errors and display them in the UI
function showFatal(msg: string) {
  const root = document.getElementById("root");
  if (root) {
    root.innerHTML = `
      <div style="padding:24px;font-family:ui-monospace,Menlo,monospace;color:#1C1C1E;background:#F5F5F7;height:100vh;overflow:auto;">
        <h1 style="font-size:18px;margin-bottom:12px;color:#FF3B30;">Trackbox 启动失败</h1>
        <pre style="white-space:pre-wrap;font-size:12px;line-height:1.6;">${msg.replace(/</g, "&lt;")}</pre>
        <p style="margin-top:12px;font-size:12px;opacity:0.6;">请把以上错误信息截图反馈</p>
      </div>
    `;
  }
}

window.addEventListener("error", (e) => {
  showFatal(`未捕获错误: ${e.message}\n${e.filename}:${e.lineno}:${e.colno}\n${e.error?.stack ?? ""}`);
});

window.addEventListener("unhandledrejection", (e) => {
  showFatal(`未处理的 Promise 异常: ${e.reason?.message ?? e.reason}\n${e.reason?.stack ?? ""}`);
});

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("Trackbox ErrorBoundary:", error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, fontFamily: "ui-monospace,Menlo,monospace", color: "#1C1C1E", background: "#F5F5F7", height: "100vh", overflow: "auto" }}>
          <h1 style={{ fontSize: 18, marginBottom: 12, color: "#FF3B30" }}>渲染失败</h1>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, lineHeight: 1.6 }}>
            {String(this.state.error.message ?? this.state.error)}
            {"\n\n"}
            {this.state.error.stack ?? ""}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

const root = document.getElementById("root")!;
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
