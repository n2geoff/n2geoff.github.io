import { h } from "../../mite/js/mite.core.min.js";

export function Header() {
    return h("header", {}, [
        h("link", {rel: "stylesheet", href:"https://cdn.jsdelivr.net/npm/feather-icons-css@1.2.0/css/feather.min.css"}),
        h("script", {src: "../../stylelite/components/theme-toggle.js"}),
        h("nav", {}, [
            h("a", {href: "/", style: "font-weight: bold"}, "Projects Home"),
            h("ul", [
                h("li", [h("a", {}, "About")]),
                h("li", [h("a", {href: "https://github.com/n2geoff?tab=repositories", target: "_NEW"}, "Github")]),
                h("li", {}, [h("theme-toggle")])
            ]),
        ])
    ])
}
