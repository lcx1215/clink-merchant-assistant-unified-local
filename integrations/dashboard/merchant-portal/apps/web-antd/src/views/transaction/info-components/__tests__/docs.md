重构处理费的展示 取值从`feeDetailList`中取到 find`type=PROCESSING_FEE` 作为处理费

- apps/web-antd/src/views/transaction/info-components/payment-details2.vue
- 类型 apps/web-antd/src/api/settlement/refund.d.ts

如果内部只包含`PROCESSING_FEE`类型 则按当前样式进行展示

如果有其他类型 则需要按照`退款`的样式进行展示

付款金额下增加一行`初始争议金额`(如果有的话) 取值`disputeAmount`和`disputeSettleCurrencyAmount` 参考其他的换汇逻辑展示 支付币种和结算币种相同则不需要展示换汇

注意: `feeTotalAmount`取值为`feeAmount`对象
