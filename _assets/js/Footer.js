import { h } from "/mite/js/mite.core.min.js";

export function Footer() {
    return h("footer",{style: "position: fixed; bottom: 0; width: stretch"}, [
        h("nav", {}, [
            h("ul", {}, []),
            h("ul", {}, [
                h("li", {html: "&copy; 2026 Geoff Doty.  All rights reserved. | Built in <a href='https://github.com/n2geoff/mite'>Mite JS</a>"}),
            ]),
            h("ul", {}, []),
        ])
    ])
}
