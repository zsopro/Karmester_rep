import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./style.css";

/** Single React mount point; application providers will be added as modules arrive. */
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
