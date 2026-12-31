// Static first-party lesson only. Creator input and project state never enter this template.
import {mount} from './lesson.js';
import {markup,style,examples} from './lesson-content';
export function mountLesson(root:ShadowRoot){
  const sheet=document.createElement('style');
  sheet.textContent=style;
  const view=document.createElement('template');
  view.innerHTML=markup;
  root.replaceChildren(sheet,view.content);
  return mount(root,examples);
}
