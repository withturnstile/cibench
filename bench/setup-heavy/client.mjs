const search = document.querySelector('#search');
const name = document.querySelector('#name');
const status = document.querySelector('[role="status"]');
const results = document.querySelector('ul');

document.querySelector('#find').onclick = async () => {
  const response = await fetch(`/projects?q=${encodeURIComponent(search.value)}`);
  const projects = await response.json();
  results.replaceChildren(...projects.map(project => {
    const item = document.createElement('li');
    item.textContent = project.name;
    return item;
  }));
  status.textContent = `${projects.length} matches`;
};

document.querySelector('#create').onclick = async () => {
  const response = await fetch('/projects', { method: 'POST', body: name.value });
  status.textContent = response.ok ? 'Project saved' : 'Could not save';
};
