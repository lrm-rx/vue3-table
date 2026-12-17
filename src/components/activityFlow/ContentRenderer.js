// 函数式渲染器：把 tooltip / icon / 弹层内容以 render 函数（含 JSX）形式渲染。
export default {
  name: "ActivityContentRenderer",
  props: {
    render: { type: Function, required: true },
    ctx: { type: Object, default: () => ({}) },
  },
  setup: (props) => () => props.render(props.ctx),
};
