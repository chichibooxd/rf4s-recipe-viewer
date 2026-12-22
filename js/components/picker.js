// The searchable bottom sheet used to choose a material
export function createPicker() {
    const picker = document.getElementById('picker');
    const title = document.getElementById('picker-title');
    const search = document.getElementById('picker-search');
    const list = document.getElementById('picker-list');
    let names = [];
    let onPick = () => {};

    function render() {
        const query = search.value.trim().toLowerCase();
        list.replaceChildren();
        names.filter(name => name.toLowerCase().includes(query)).forEach(name => {
            const row = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = name;
            button.addEventListener('click', () => {
                close();
                onPick(name);
            });
            row.appendChild(button);
            list.appendChild(row);
        });
    }

    function open(heading, choices, choose) {
        title.textContent = heading;
        names = choices;
        onPick = choose;
        search.value = '';
        render();
        picker.hidden = false;
        search.focus();
    }

    function close() {
        picker.hidden = true;
    }

    search.addEventListener('input', render);
    document.getElementById('picker-close-btn').addEventListener('click', close);
    picker.addEventListener('click', (e) => { if (e.target === picker) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

    return { open, close };
}
