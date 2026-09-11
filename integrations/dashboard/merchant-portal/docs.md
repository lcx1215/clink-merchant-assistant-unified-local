## 焦点判断

- document.hasFocus() 判断当前页面是否获取焦点
- document.hidden 判断当前页面是否隐藏

```js
if (!document.hidden && document.hasFocus()) {
  // 没有隐藏 & 获取焦点
} else {
  // 其他的页面
}
```

主要解决问题为两个屏幕, 两个浏览器窗口, 只会在未获取焦点的屏幕进行通知
