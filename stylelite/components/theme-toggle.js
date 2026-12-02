/**
 * Theme Toggle Web Component
 *
 * Simple web component designed to provide a toggleable theme icon
 * from light mode to dark mode.
 *
 * REQUIRES: Feather Icons
 *
 * @author Geoff Doty
 * @source https://github.com/n2geoff/stylelite
 */
class ThemeToggle extends HTMLElement {
    constructor() {
        super();
        let theme = document.documentElement.getAttribute('data-theme');
        this.isLight = (theme === "dark") ? false : true;
    }

    connectedCallback() {
        this.render();
        this.addEventListener('click', this.toggleTheme.bind(this));
    }

    toggleTheme() {
        this.isLight = !this.isLight;
        document.documentElement.setAttribute('data-theme', this.isLight ? 'light' : 'dark');
        this.render();
    }

    render() {
        this.innerHTML = `
            <style>
                theme-toggle:hover {
                    cursor: pointer;
                }
            </style>
            ${this.isLight
                ? '<i class="ft-moon"></i>'
                : '<i class="ft-sun"></i>'
            }
        `;
    }
}

customElements.define('theme-toggle', ThemeToggle);
