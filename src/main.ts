import { mount } from "svelte";
import "./ui/theme/tokens.css";
import "./ui/theme/components.css";
import "./ui/theme/editor.css";
import "./ui/theme/app.css";
import App from "./ui/App.svelte";

const target = document.getElementById("app");
if (!target) throw new Error("#app fehlt in index.html");

export default mount(App, { target });
