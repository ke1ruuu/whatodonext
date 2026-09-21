# Prompt evals

The TypeScript agents had no tests of any kind. That is how a required
`detailLevel` field survived in the roadmap schema while no prompt ever asked
for it — every roadmap generation was one model whim away from failing
validation, and nothing would have caught it before a user did.

These are the workshop's Module 7 patterns applied to this product's agents.

```bash
pip install -e '.[evals]'
pytest evals/
```

`OutputEvaluator` judges answer quality with a rubric. `TrajectoryEvaluator`
judges tool order and is not used here — these agents have no tools. What
replaces it is `test_schemas.py`: cheap structural assertions that run without
a model and catch the class of bug described above.
