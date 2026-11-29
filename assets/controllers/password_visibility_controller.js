/*!
 * Post Office
 * Copyright (C) 2026 Sebastian Meyer <sebastian.meyer@opencultureconsulting.com>
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <http://www.gnu.org/licenses/>.
 */

import { Controller } from '@hotwired/stimulus';

/**
 * Shows or hides the password in a password field.
 * Rendered for every PasswordType field by the password_widget block in templates/form/theme.html.twig.
 */
export default class extends Controller {
    static targets = ['input', 'button', 'show', 'hide'];

    connect() {
        this.update(false);
    }

    disconnect() {
        // Never leave a visible password behind in Turbo's page cache.
        this.update(false);
    }

    toggle() {
        this.update(this.inputTarget.type === 'password');
        this.inputTarget.focus();
    }

    update(visible) {
        this.inputTarget.type = visible ? 'text' : 'password';
        this.buttonTarget.setAttribute('aria-pressed', visible ? 'true' : 'false');
        this.showTarget.classList.toggle('d-none', visible);
        this.hideTarget.classList.toggle('d-none', !visible);
    }
}
