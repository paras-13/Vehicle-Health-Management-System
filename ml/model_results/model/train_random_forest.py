from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.multiclass import OneVsRestClassifier
from common import run_experiment


def main():
    classifier = OneVsRestClassifier(RandomForestClassifier(n_estimators=200, random_state=42))
    regressor = RandomForestRegressor(n_estimators=200, random_state=42)
    run_experiment("random_forest", classifier=classifier, regressor=regressor)


if __name__ == "__main__":
    main()
