import {h,route} from "../js/mite.core.min.js";

// Master View
const Home = ({state}) => h('div', [
    h('h1', 'Project Dashboard'),
    h('ul', [
        state.projects.map(p => h('li', [
          h('a', { href: `/project/${p.id}` }, `View ${p.name}`)
        ])
      )
    ])
]);

// Detail View
const Detaild = ({state, update, params}) => {
  const project = state.projects.find(p => p.id == params.id);

  return h('article', [

    h('header', {}, h('h2', {}, project?.name || 'Not Found')),
    h('p', {}, 'Detailed project metrics would go here.'),
    h('footer', [h('a', { href: '/' }, '← Back Home')])
  ]);
};

const routes = {
  '/': Home,
  '/project/:id': Detail,
  '404': () => h('h1', {}, '404: Lost in space')
};

const state = {
  projects: [
    { id: 1, name: 'Alpha Station' },
    { id: 2, name: 'Deep Space 9' }
  ]
};

route('#app', routes, state);